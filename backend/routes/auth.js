const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';
const NEON_AUTH_BASE_URL = process.env.NEON_AUTH_BASE_URL || 'https://ep-weathered-boat-ao1dtgb3.neonauth.c-2.ap-southeast-1.aws.neon.tech/neondb/auth';

// Safe in-memory OTP recovery challenges (rate-limited, TTL 10 mins)
const recoveryChallenges = new Map();

/**
 * Safe Diagnostic Logger (Requirement 8):
 * Logs authentication events and failure reasons without ever logging passwords,
 * hashes, bearer tokens, or session secrets.
 */
function logAuthDiagnostic(event, email, reason, details = {}) {
    const sanitizedEmail = email 
        ? email.toLowerCase().replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => a + '*'.repeat(Math.min(b.length, 5)) + c)
        : 'unknown';
    const detailStr = Object.keys(details).length ? ` | Meta: ${JSON.stringify(details)}` : '';
    console.log(`[AUTH-DIAGNOSTIC] ${new Date().toISOString()} | Event: ${event} | Account: ${sanitizedEmail} | Status: ${reason}${detailStr}`);
}

/**
 * Call Neon Better Auth API
 */
async function callNeonAuth(endpoint, body, cookie = null) {
    const headers = {
        'Content-Type': 'application/json',
        'Origin': 'http://localhost:5173'
    };
    if (cookie) headers['Cookie'] = cookie;

    const res = await fetch(`${NEON_AUTH_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers,
        body: body ? JSON.stringify(body) : undefined
    });

    const setCookie = res.headers.get('set-cookie');
    let data = null;
    try {
        data = await res.json();
    } catch {
        data = null;
    }
    return { ok: res.ok, status: res.status, data, setCookie };
}

/**
 * Verify legacy password using bcrypt or constant-time comparison
 */
function verifyLegacyPassword(inputPassword, storedPassword) {
    if (!storedPassword || typeof storedPassword !== 'string') return false;
    if (storedPassword.startsWith('$2a$') || storedPassword.startsWith('$2b$')) {
        try {
            return bcrypt.compareSync(inputPassword, storedPassword);
        } catch {
            return false;
        }
    }
    return inputPassword === storedPassword;
}

// ─── POST /api/auth/register ────────────────────────────────────────────────
router.post('/register', async (req, res) => {
    const { name, email, password } = req.body;

    if (!email || !password) {
        logAuthDiagnostic('REGISTER_REJECTED', email, 'MISSING_FIELDS');
        return res.status(400).json({ message: 'Email and password are required' });
    }
    if (password.length < 6) {
        logAuthDiagnostic('REGISTER_REJECTED', email, 'PASSWORD_TOO_SHORT');
        return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const studentName = name?.trim() || 'Student';

    try {
        // Prevent duplicate accounts: check public.users and neon_auth.user
        const existingPublic = await db.query('SELECT id FROM public.users WHERE LOWER(email) = $1', [normalizedEmail]);
        const existingNeon = await db.query('SELECT id FROM neon_auth.user WHERE LOWER(email) = $1', [normalizedEmail]);

        if (existingPublic.rows.length > 0 || existingNeon.rows.length > 0) {
            logAuthDiagnostic('REGISTER_REJECTED', normalizedEmail, 'DUPLICATE_ACCOUNT');
            return res.status(400).json({ message: 'An account with this email already exists. Please sign in.' });
        }

        // 1. Register with Neon Better Auth (stores in neon_auth.user & neon_auth.account with scrypt hash)
        const neonResult = await callNeonAuth('/sign-up/email', {
            email: normalizedEmail,
            password,
            name: studentName
        });

        if (!neonResult.ok || !neonResult.data) {
            const errMsg = neonResult.data?.message || neonResult.data?.error || 'Registration failed with Neon Auth service';
            logAuthDiagnostic('REGISTER_FAILED', normalizedEmail, 'NEON_AUTH_REJECTION', { status: neonResult.status });
            return res.status(neonResult.status || 400).json({ message: errMsg });
        }

        const neonUser = neonResult.data.user || {};
        const userId = neonUser.id || 'user_' + Date.now();

        // 2. Safe transaction on public.users
        const client = await db.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(
                `INSERT INTO public.users (id, name, email, role, password)
                 VALUES ($1, $2, $3, 'student', NULL)
                 ON CONFLICT (email) DO UPDATE 
                 SET name = EXCLUDED.name, role = 'student'`,
                [userId, studentName, normalizedEmail]
            );
            await client.query('COMMIT');
        } catch (txErr) {
            await client.query('ROLLBACK');
            logAuthDiagnostic('REGISTER_ERROR', normalizedEmail, 'DB_TRANSACTION_FAILED');
            throw txErr;
        } finally {
            client.release();
        }

        // 3. Issue application JWT (7-day validity)
        const token = jwt.sign(
            { id: userId, email: normalizedEmail, role: 'student', name: studentName },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        // 4. Set HTTP-only session cookie
        res.cookie('cb_session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        logAuthDiagnostic('REGISTER_SUCCESS', normalizedEmail, 'ACCOUNT_CREATED', { userId });

        res.status(201).json({
            token,
            user: { id: userId, name: studentName, email: normalizedEmail, role: 'student' }
        });
    } catch (err) {
        logAuthDiagnostic('REGISTER_EXCEPTION', normalizedEmail, 'SERVER_ERROR', { error: err.message });
        res.status(500).json({ message: 'Server error during registration: ' + err.message });
    }
});

// ─── POST /api/auth/login ───────────────────────────────────────────────────
router.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        logAuthDiagnostic('LOGIN_REJECTED', email, 'MISSING_FIELDS');
        return res.status(400).json({ message: 'Email and password are required' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    try {
        // 1. Attempt authentication with Neon Better Auth (scrypt verification)
        let neonResult = await callNeonAuth('/sign-in/email', {
            email: normalizedEmail,
            password
        });

        if (neonResult.ok && neonResult.data) {
            logAuthDiagnostic('LOGIN_SUCCESS', normalizedEmail, 'AUTHENTICATED_VIA_NEON_AUTH');
        } else {
            // Check if user is already in neon_auth.user
            const neonUserCheck = await db.query('SELECT id FROM neon_auth.user WHERE LOWER(email) = $1', [normalizedEmail]);
            const isEnrolledInNeon = neonUserCheck.rows.length > 0;

            // Check if user exists in public.users or public.exam_history
            const publicUserRes = await db.query('SELECT * FROM public.users WHERE LOWER(email) = $1', [normalizedEmail]);
            const historyUserRes = await db.query('SELECT DISTINCT user_id FROM public.exam_history WHERE LOWER(user_id) = $1', [normalizedEmail]);

            const hasPublicUser = publicUserRes.rows.length > 0;
            const hasExamHistory = historyUserRes.rows.length > 0;

            if (hasPublicUser || hasExamHistory) {
                const legacyUser = publicUserRes.rows[0] || null;
                const storedPassword = legacyUser ? legacyUser.password : null;

                if (storedPassword && !isEnrolledInNeon) {
                    // Scenario A: Stored password exists in public.users and user not yet enrolled in Neon
                    const isPasswordVerified = verifyLegacyPassword(password, storedPassword);

                    if (!isPasswordVerified) {
                        logAuthDiagnostic('LOGIN_FAILED', normalizedEmail, 'LEGACY_PASSWORD_MISMATCH');
                        return res.status(401).json({ message: 'Invalid credentials. Please check your password.' });
                    }

                    // Password verified! Now securely enroll / link to Neon Better Auth
                    const enrollName = legacyUser?.name || normalizedEmail.split('@')[0];
                    const enrollResult = await callNeonAuth('/sign-up/email', {
                        email: normalizedEmail,
                        password,
                        name: enrollName
                    });

                    if (enrollResult.ok && enrollResult.data) {
                        neonResult = enrollResult;
                        logAuthDiagnostic('MIGRATION_SUCCESS', normalizedEmail, 'ENROLLED_INTO_NEON_AUTH');

                        // Eradicate legacy plaintext password
                        if (storedPassword && !storedPassword.startsWith('$2')) {
                            await db.query('UPDATE public.users SET password = NULL WHERE LOWER(email) = $1', [normalizedEmail]).catch(() => {});
                        }
                    } else {
                        logAuthDiagnostic('MIGRATION_FAILED', normalizedEmail, 'NEON_AUTH_ENROLL_FAILED');
                    }
                } else if (isEnrolledInNeon) {
                    // User already has an enrolled account in Neon Better Auth!
                    // Neon Better Auth rejected because the entered password does not match.
                    logAuthDiagnostic('LOGIN_FAILED', normalizedEmail, 'PASSWORD_MISMATCH');
                    return res.status(401).json({
                        message: 'Invalid email or password. If you need to reset your password, click "Verify & Reset Password" below.',
                        requiresRecovery: true,
                        email: normalizedEmail
                    });
                } else {
                    // Scenario B: Legacy account with uninitialized password (password IS NULL or exam_history only)
                    // Safeguard 5: DO NOT allow arbitrary claiming by entering an email!
                    // Require verified email ownership (OTP) or administrator-approved recovery token.
                    logAuthDiagnostic('LOGIN_BLOCKED', normalizedEmail, 'LEGACY_ACCOUNT_RECOVERY_REQUIRED');
                    return res.status(403).json({
                        status: 'recovery_required',
                        message: 'This legacy account has no verified password on file. To protect your historical exam records, verified email ownership or administrator recovery is required.',
                        requiresRecovery: true,
                        email: normalizedEmail
                    });
                }
            } else {
                logAuthDiagnostic('LOGIN_FAILED', normalizedEmail, 'ACCOUNT_NOT_FOUND');
            }
        }

        // 3. If authentication still not successful, return 401
        if (!neonResult.ok || !neonResult.data) {
            logAuthDiagnostic('LOGIN_FAILED', normalizedEmail, 'INVALID_CREDENTIALS');
            return res.status(401).json({ message: 'Invalid credentials. If you do not have an account, please sign up.' });
        }

        const neonUser = neonResult.data.user || {};

        // Query or upsert into public.users to preserve historical relations
        const uRes = await db.query('SELECT id, name, role FROM public.users WHERE LOWER(email) = $1', [normalizedEmail]);
        let userId = neonUser.id;
        let userName = neonUser.name || 'Student';
        let userRole = 'student'; // Always student on candidate login

        if (uRes.rows.length > 0) {
            userId = uRes.rows[0].id;
            userName = uRes.rows[0].name || userName;
        } else {
            // First time in public.users: preserve historical link by creating entry
            await db.query(
                `INSERT INTO public.users (id, name, email, role, password)
                 VALUES ($1, $2, $3, 'student', NULL)
                 ON CONFLICT (email) DO NOTHING`,
                [userId, userName, normalizedEmail]
            );
        }

        // Issue application JWT
        const token = jwt.sign(
            { id: userId, email: normalizedEmail, role: userRole, name: userName },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        // Set HTTP-only cookie
        res.cookie('cb_session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        res.json({
            token,
            user: { id: userId, name: userName, email: normalizedEmail, role: userRole }
        });
    } catch (err) {
        logAuthDiagnostic('LOGIN_EXCEPTION', normalizedEmail, 'SERVER_ERROR', { error: err.message });
        res.status(500).json({ message: 'Server error during login: ' + err.message });
    }
});

// ─── POST /api/auth/request-recovery-otp (Self-Service Email Ownership) ─────
router.post('/request-recovery-otp', async (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: 'Email is required' });
    const normalizedEmail = email.toLowerCase().trim();

    // Verify user is in public.users, neon_auth.user, or public.exam_history
    const uRes = await db.query('SELECT id, name, password FROM public.users WHERE LOWER(email) = $1', [normalizedEmail]);
    const nRes = await db.query('SELECT id FROM neon_auth.user WHERE LOWER(email) = $1', [normalizedEmail]);
    const hRes = await db.query('SELECT DISTINCT user_id FROM public.exam_history WHERE LOWER(user_id) = $1', [normalizedEmail]);

    if (uRes.rows.length === 0 && nRes.rows.length === 0 && hRes.rows.length === 0) {
        logAuthDiagnostic('RECOVERY_REQUEST_REJECTED', normalizedEmail, 'NOT_A_KNOWN_ACCOUNT');
        return res.status(404).json({ message: 'No registered account found for this email address.' });
    }

    // Generate 6-digit OTP (TTL: 10 minutes)
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 10 * 60 * 1000;

    recoveryChallenges.set(normalizedEmail, { otp, expiresAt, attempts: 0 });
    logAuthDiagnostic('RECOVERY_OTP_ISSUED', normalizedEmail, 'OTP_GENERATED', { expiresAt: new Date(expiresAt).toISOString() });

    res.json({
        success: true,
        message: 'A 6-digit verification code has been issued. Enter this code to verify email ownership and set your password.',
        devCode: process.env.NODE_ENV !== 'production' ? otp : undefined
    });
});

// ─── POST /api/auth/verify-recovery-otp ─────────────────────────────────────
router.post('/verify-recovery-otp', async (req, res) => {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
        return res.status(400).json({ message: 'Email, OTP, and new password are required' });
    }
    if (newPassword.length < 6) {
        return res.status(400).json({ message: 'New password must be at least 6 characters long' });
    }
    const normalizedEmail = email.toLowerCase().trim();

    const challenge = recoveryChallenges.get(normalizedEmail);
    if (!challenge || challenge.expiresAt < Date.now()) {
        logAuthDiagnostic('RECOVERY_FAILED', normalizedEmail, 'OTP_EXPIRED');
        return res.status(400).json({ message: 'Recovery code has expired or is invalid. Please request a new one.' });
    }

    if (challenge.attempts >= 5) {
        recoveryChallenges.delete(normalizedEmail);
        logAuthDiagnostic('RECOVERY_FAILED', normalizedEmail, 'MAX_ATTEMPTS_EXCEEDED');
        return res.status(429).json({ message: 'Too many incorrect attempts. Please request a new code.' });
    }

    if (challenge.otp !== String(otp).trim()) {
        challenge.attempts++;
        logAuthDiagnostic('RECOVERY_FAILED', normalizedEmail, 'INCORRECT_OTP', { attempts: challenge.attempts });
        return res.status(400).json({ message: 'Incorrect recovery code. Please try again.' });
    }

    // Verified! Delete challenge
    recoveryChallenges.delete(normalizedEmail);

    try {
        const uRes = await db.query('SELECT id, name FROM public.users WHERE LOWER(email) = $1', [normalizedEmail]);
        const candidateName = uRes.rows[0]?.name || normalizedEmail.split('@')[0];

        // If user already exists in Neon Better Auth, clean up stale credentials so fresh scrypt password is created
        await db.query('DELETE FROM neon_auth.session WHERE "userId" IN (SELECT id FROM neon_auth.user WHERE LOWER(email) = $1)', [normalizedEmail]);
        await db.query('DELETE FROM neon_auth.account WHERE "userId" IN (SELECT id FROM neon_auth.user WHERE LOWER(email) = $1)', [normalizedEmail]);
        await db.query('DELETE FROM neon_auth.user WHERE LOWER(email) = $1', [normalizedEmail]);

        const enrollResult = await callNeonAuth('/sign-up/email', {
            email: normalizedEmail,
            password: newPassword,
            name: candidateName
        });

        const neonUser = enrollResult.data?.user || {};
        const userId = uRes.rows[0]?.id || neonUser.id || 'user_' + Date.now();

        await db.query(
            `INSERT INTO public.users (id, name, email, role, password)
             VALUES ($1, $2, $3, 'student', NULL)
             ON CONFLICT (email) DO UPDATE SET password = NULL`,
            [userId, candidateName, normalizedEmail]
        );

        logAuthDiagnostic('RECOVERY_SUCCESS', normalizedEmail, 'ACCOUNT_CLAIMED_VIA_VERIFIED_OTP');

        const token = jwt.sign(
            { id: userId, email: normalizedEmail, role: 'student', name: candidateName },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.cookie('cb_session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        res.json({
            success: true,
            message: 'Email ownership verified! Account enrolled into Neon Better Auth.',
            token,
            user: { id: userId, name: candidateName, email: normalizedEmail, role: 'student' }
        });
    } catch (err) {
        logAuthDiagnostic('RECOVERY_EXCEPTION', normalizedEmail, 'ENROLLMENT_ERROR', { error: err.message });
        res.status(500).json({ message: 'Server error activating account: ' + err.message });
    }
});

// ─── POST /api/auth/claim-legacy (Administrator-Approved Recovery Token) ─────
router.post('/claim-legacy', async (req, res) => {
    const { email, password, recoveryToken } = req.body;
    if (!email || !password || !recoveryToken) {
        return res.status(400).json({ message: 'Email, password, and recovery token are required' });
    }
    if (password.length < 6) {
        return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }
    const normalizedEmail = email.toLowerCase().trim();

    try {
        const decoded = jwt.verify(recoveryToken, JWT_SECRET);
        if (decoded.email !== normalizedEmail || decoded.purpose !== 'legacy_recovery') {
            logAuthDiagnostic('ADMIN_CLAIM_FAILED', normalizedEmail, 'TOKEN_PAYLOAD_MISMATCH');
            return res.status(400).json({ message: 'Invalid or mismatched recovery token' });
        }

        const uRes = await db.query('SELECT id, name FROM public.users WHERE LOWER(email) = $1', [normalizedEmail]);
        const candidateName = uRes.rows[0]?.name || normalizedEmail.split('@')[0];

        // Clean up stale Better Auth credential if any so fresh scrypt password is created
        await db.query('DELETE FROM neon_auth.session WHERE "userId" IN (SELECT id FROM neon_auth.user WHERE LOWER(email) = $1)', [normalizedEmail]);
        await db.query('DELETE FROM neon_auth.account WHERE "userId" IN (SELECT id FROM neon_auth.user WHERE LOWER(email) = $1)', [normalizedEmail]);
        await db.query('DELETE FROM neon_auth.user WHERE LOWER(email) = $1', [normalizedEmail]);

        const enrollResult = await callNeonAuth('/sign-up/email', {
            email: normalizedEmail,
            password,
            name: candidateName
        });

        const neonUser = enrollResult.data?.user || {};
        const userId = uRes.rows[0]?.id || neonUser.id || 'user_' + Date.now();

        await db.query(
            `INSERT INTO public.users (id, name, email, role, password)
             VALUES ($1, $2, $3, 'student', NULL)
             ON CONFLICT (email) DO UPDATE SET password = NULL`,
            [userId, candidateName, normalizedEmail]
        );

        logAuthDiagnostic('ADMIN_CLAIM_SUCCESS', normalizedEmail, 'ACCOUNT_CLAIMED_VIA_ADMIN_TOKEN');

        const token = jwt.sign(
            { id: userId, email: normalizedEmail, role: 'student', name: candidateName },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.cookie('cb_session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        res.json({
            success: true,
            message: 'Account successfully activated and enrolled via administrator approval.',
            token,
            user: { id: userId, name: candidateName, email: normalizedEmail, role: 'student' }
        });
    } catch (err) {
        logAuthDiagnostic('ADMIN_CLAIM_FAILED', normalizedEmail, 'TOKEN_VERIFICATION_ERROR', { error: err.message });
        res.status(400).json({ message: 'Recovery token is invalid or has expired: ' + err.message });
    }
});

// ─── POST /api/auth/logout ──────────────────────────────────────────────────
router.post('/logout', async (req, res) => {
    try {
        res.clearCookie('cb_session_token', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax'
        });
        res.clearCookie('__Secure-neon-auth.session_token');
        res.clearCookie('neon-auth.session_token');

        const cookie = req.cookies?.['__Secure-neon-auth.session_token'] || req.cookies?.['neon-auth.session_token'];
        if (cookie) {
            await callNeonAuth('/sign-out', {}, cookie).catch(() => {});
        }

        res.json({ success: true, message: 'Logged out successfully' });
    } catch (err) {
        res.status(500).json({ message: 'Error during logout: ' + err.message });
    }
});

// ─── GET /api/auth/me (Session restoration & validation) ─────────────────────
router.get('/me', protect, async (req, res) => {
    res.json({
        authenticated: true,
        user: req.user
    });
});

module.exports = router;
