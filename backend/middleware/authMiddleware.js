const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';

// Cache for JWKS public keys
let jwksCache = { keys: {}, lastFetched: 0 };
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

async function getNeonAuthPublicKey(kid) {
    const now = Date.now();
    if (jwksCache.keys[kid] && (now - jwksCache.lastFetched) < CACHE_TTL_MS) {
        return jwksCache.keys[kid];
    }

    try {
        // Query PostgreSQL neon_auth.jwks directly
        const jwksRes = await db.query('SELECT id, "publicKey" FROM neon_auth.jwks');
        for (const row of jwksRes.rows) {
            const jwk = typeof row.publicKey === 'string' ? JSON.parse(row.publicKey) : row.publicKey;
            const keyObj = crypto.createPublicKey({ key: jwk, format: 'jwk' });
            jwksCache.keys[row.id] = keyObj;
        }
        jwksCache.lastFetched = now;
        return jwksCache.keys[kid] || null;
    } catch (err) {
        console.warn('Failed to load JWKS from neon_auth.jwks:', err.message);
        return null;
    }
}

/**
 * Protect middleware:
 * Authenticates request via:
 * 1. Bearer token in Authorization header
 * 2. cb_session_token or neon-auth session cookie
 * Cryptographically validates HS256 JWT, EdDSA JWT, or active DB session.
 */
const protect = async (req, res, next) => {
    let token = req.header('Authorization');
    if (token && token.startsWith('Bearer ')) {
        token = token.slice(7).trim();
    } else if (req.cookies && (req.cookies.cb_session_token || req.cookies['__Secure-neon-auth.session_token'] || req.cookies['neon-auth.session_token'])) {
        token = req.cookies.cb_session_token || req.cookies['__Secure-neon-auth.session_token'] || req.cookies['neon-auth.session_token'];
    }

    if (!token) {
        return res.status(401).json({ message: 'No authentication token provided, authorization denied' });
    }

    // Attempt 1: Verify as Application JWT (HS256)
    try {
        const decoded = jwt.verify(token, JWT_SECRET); // Enforces expiration
        
        // Server-side check: if role claimed is admin, verify against public.users
        let role = decoded.role || 'student';
        if (role === 'admin') {
            const adminCheck = await db.query(
                'SELECT id, role, email, name FROM public.users WHERE (id = $1 OR LOWER(email) = LOWER($2)) AND role = $3',
                [decoded.id, decoded.email, 'admin']
            );
            if (adminCheck.rows.length === 0) {
                return res.status(403).json({ message: 'Unauthorized: Admin privileges revoked or invalid' });
            }
            req.user = {
                id: adminCheck.rows[0].id,
                email: adminCheck.rows[0].email,
                name: adminCheck.rows[0].name,
                role: 'admin'
            };
            return next();
        }

        req.user = {
            id: decoded.id,
            email: decoded.email,
            name: decoded.name || 'Student',
            role: 'student'
        };
        return next();
    } catch (hsErr) {
        // Not a valid application HS256 JWT, continue to EdDSA / session checks
    }

    // Attempt 2: Check if it is a 3-part EdDSA JWT from Neon Auth
    const parts = token.split('.');
    if (parts.length === 3) {
        try {
            const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
            if (header.alg === 'EdDSA' && header.kid) {
                const pubKey = await getNeonAuthPublicKey(header.kid);
                if (pubKey) {
                    const data = Buffer.from(parts[0] + '.' + parts[1]);
                    const signature = Buffer.from(parts[2], 'base64url');
                    const isValid = crypto.verify(null, data, pubKey, signature);
                    if (isValid) {
                        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
                        // Verify expiration
                        const nowSec = Math.floor(Date.now() / 1000);
                        if (payload.exp && payload.exp < nowSec) {
                            return res.status(401).json({ message: 'Neon Auth token has expired' });
                        }

                        // Query public.users for role
                        const uRes = await db.query('SELECT id, name, role FROM public.users WHERE LOWER(email) = LOWER($1)', [payload.email]);
                        const userRow = uRes.rows[0] || {};

                        req.user = {
                            id: userRow.id || payload.sub || payload.id,
                            email: payload.email,
                            name: payload.name || userRow.name || 'Student',
                            role: userRow.role === 'admin' ? 'admin' : 'student'
                        };
                        return next();
                    }
                }
            }
        } catch (edErr) {
            // EdDSA verification failed
        }
    }

    // Attempt 3: Check as opaque session token in neon_auth.session
    try {
        const sessionRes = await db.query(
            `SELECT s.id as "sessionId", s."userId", s."expiresAt", u.email, u.name
             FROM neon_auth.session s
             JOIN neon_auth.user u ON s."userId" = u.id
             WHERE s.token = $1 AND s."expiresAt" > NOW()`,
            [token]
        );

        if (sessionRes.rows.length > 0) {
            const sRow = sessionRes.rows[0];
            const uRes = await db.query('SELECT id, name, role FROM public.users WHERE LOWER(email) = LOWER($1)', [sRow.email]);
            const userRow = uRes.rows[0] || {};

            req.user = {
                id: userRow.id || sRow.userId,
                email: sRow.email,
                name: sRow.name || userRow.name || 'Student',
                role: userRow.role === 'admin' ? 'admin' : 'student'
            };
            return next();
        }
    } catch (sessionErr) {
        console.warn('Session verification fallback error:', sessionErr.message);
    }

    return res.status(401).json({ message: 'Authentication token is invalid or expired' });
};

/**
 * Admin role guard:
 * Strictly enforces that req.user has verified role === 'admin'.
 */
const admin = (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
        return next();
    }
    return res.status(403).json({ message: 'Not authorized: Admin privileges required' });
};

module.exports = { protect, admin };
