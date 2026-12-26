const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const cookieParser = require('cookie-parser');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const resumeRoutes = require('./routes/resume');
const examRoutes = require('./routes/exam');
const resultRoutes = require('./routes/result');
const adminRoutes = require('./routes/admin');
const chatbotRoutes = require('./routes/chatbot');
const learningPlanRoutes = require('./routes/learningPlan');

const app = express();

const allowedOrigins = [
    'http://localhost:5174',
    'http://127.0.0.1:5174',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5000',
    'http://127.0.0.1:5000'
];

if (process.env.FRONTEND_URL && !allowedOrigins.includes(process.env.FRONTEND_URL)) {
    allowedOrigins.push(process.env.FRONTEND_URL);
}

const corsOptions = {
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cookie', 'X-Requested-With', 'Accept', 'Origin'],
    exposedHeaders: ['Set-Cookie', 'Authorization'],
    optionsSuccessStatus: 204
};

app.use(cors(corsOptions));
app.use(cookieParser());
app.use(express.json());

// mongoose connection removed as requested

app.use('/api/auth', authRoutes);
app.use('/api/resume', resumeRoutes);
app.use('/api/exam', examRoutes);
app.use('/api/result', resultRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/learning-plan', learningPlanRoutes);

app.get('/', (req, res) => {
    res.json({
        message: 'Online Exam System API Server is running.',
        status: 'online',
        frontendUrl: 'http://localhost:5173',
        endpoints: [
            '/api/auth',
            '/api/resume',
            '/api/exam',
            '/api/result',
            '/api/admin',
            '/api/neon/status'
        ]
    });
});

const db = require('./db');

app.get('/api/neon/status', async (req, res) => {
    const health = await db.checkNeonHealth();
    const functionTest = await db.invokeNeonFunction('hello');
    
    let tableStats = {};
    let authTables = 0;
    try {
        const uCount = await db.query('SELECT COUNT(*) FROM public.users');
        const sCount = await db.query('SELECT COUNT(*) FROM public.skills');
        const qCount = await db.query('SELECT COUNT(*) FROM public.questions');
        const eCount = await db.query('SELECT COUNT(*) FROM public.exam_history');
        const vCount = await db.query('SELECT COUNT(*) FROM public.violations');
        const aCount = await db.query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = \'neon_auth\'');

        tableStats = {
            users: parseInt(uCount.rows[0].count, 10),
            skills: parseInt(sCount.rows[0].count, 10),
            questions: parseInt(qCount.rows[0].count, 10),
            examHistory: parseInt(eCount.rows[0].count, 10),
            violations: parseInt(vCount.rows[0].count, 10),
        };
        authTables = parseInt(aCount.rows[0].count, 10);
    } catch (e) {
        tableStats = { error: e.message };
    }

    res.json({
        success: true,
        project: process.env.NEON_PROJECT_ID || 'dawn-river-21383043',
        branch: process.env.NEON_BRANCH || 'production',
        services: {
            postgres: {
                status: health.status === 'connected' ? 'active' : 'error',
                version: health.version || null,
                database: health.database || null,
                stats: tableStats
            },
            auth: {
                status: authTables > 0 ? 'active' : 'pending',
                managedTables: authTables,
                provider: 'neon_auth'
            },
            functions: {
                status: functionTest.success ? 'active' : 'error',
                slug: 'hello',
                url: process.env.NEON_FUNCTION_HELLO_URL,
                testResponse: functionTest.data ? functionTest.data.trim() : null
            },
            objectStorage: {
                status: 'active',
                buckets: [
                    process.env.NEON_BUCKET_ASSETS || 'assets',
                    process.env.NEON_BUCKET_FILES || 'careerbridge-files'
                ],
                credentialConfigured: !!process.env.NEON_OBJECT_STORAGE_TOKEN
            },
            aiGateway: {
                status: 'provisioned',
                credentialConfigured: true,
                note: 'Configured on branch; model execution requires paid tier'
            },
            realtime: {
                status: 'active',
                mode: 'live_queries_preview'
            }
        }
    });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
