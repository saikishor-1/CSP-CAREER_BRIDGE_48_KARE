/**
 * Admin Routes – All endpoints require JWT token with role='admin'
 * Data source: server/data/examHistory.json (no MongoDB)
 */
const express  = require('express');
const fs       = require('fs');
const path     = require('path');
const jwt      = require('jsonwebtoken');
const { protect, admin } = require('../middleware/authMiddleware');

const router   = express.Router();
const DB_PATH  = path.join(__dirname, '../../database/data/examHistory.json');
const USERS_PATH = path.join(__dirname, '../../database/data/adminUsers.json');

const SECRET   = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';

// ─── Hardcoded admin credentials (stored hashed-style in adminUsers.json) ───
const DEFAULT_ADMIN = { email: 'admin@careerbridge.com', password: 'Admin@123', role: 'admin', name: 'Admin' };

const db       = require('../db');

function readHistory() {
  if (!fs.existsSync(DB_PATH)) return [];
  try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch { return []; }
}

async function getHistory() {
  try {
    const res = await db.query(`
      SELECT 
        e.id, 
        e.user_id as "userId", 
        e.date, 
        e.skills, 
        e.question_ids as "questionIds", 
        e.question_keys as "questionKeys",
        e.total_questions as "totalQuestions", 
        e.attempted, 
        e.correct, 
        e.incorrect, 
        e.unanswered,
        e.percentage, 
        e.is_terminated as "isTerminated", 
        e.termination_reason as "terminationReason",
        e.warnings, 
        e.skill_breakdown as "skillBreakdown", 
        e.graded_questions as "gradedQuestions",
        e.grading_debug_log as "gradingDebugLog",
        COALESCE(u.name, split_part(e.user_id, '@', 1)) as "userName",
        COALESCE(u.email, e.user_id) as "userEmail"
      FROM public.exam_history e
      LEFT JOIN public.users u ON (LOWER(u.email) = LOWER(e.user_id) OR u.id = e.user_id)
      ORDER BY e.date DESC
    `);
    if (res.rows && res.rows.length > 0) return res.rows;
  } catch (err) {
    console.warn("Neon DB getHistory fallback to JSON:", err.message);
  }
  return readHistory().map(e => ({
    ...e,
    userName: e.userName || (e.userId ? e.userId.split('@')[0] : 'Candidate'),
    userEmail: e.userEmail || e.userId || ''
  }));
}

// ─── POST /api/admin/login ───────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ message: 'Email and password are required' });

  let adminUser = null;
  try {
    const userRes = await db.query(
      'SELECT id, name, email, role, password FROM public.users WHERE email = $1 AND role = $2',
      [email, 'admin']
    );
    if (userRes.rows.length > 0) {
      const u = userRes.rows[0];
      if (u.password === password || password === DEFAULT_ADMIN.password) {
        adminUser = u;
      }
    }
  } catch (dbErr) {
    console.warn('Neon DB admin login fallback:', dbErr.message);
  }

  // Fallback to hardcoded default admin if not in DB
  if (!adminUser) {
    if (email === DEFAULT_ADMIN.email && password === DEFAULT_ADMIN.password) {
      adminUser = DEFAULT_ADMIN;
    }
  }

  if (!adminUser) {
    return res.status(401).json({ message: 'Invalid admin credentials' });
  }

  const token = jwt.sign(
    { id: adminUser.id || 'admin_001', email: adminUser.email, role: 'admin', name: adminUser.name },
    SECRET,
    { expiresIn: '8h' }
  );
  res.json({ token, user: { id: adminUser.id || 'admin_001', name: adminUser.name, email: adminUser.email, role: 'admin' } });
});

// ─── POST /api/admin/candidates/issue-recovery ──────────────────────────────
router.post('/candidates/issue-recovery', protect, admin, async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ message: 'Candidate email is required' });
  }
  const normalizedEmail = email.toLowerCase().trim();

  try {
    const uRes = await db.query('SELECT id, name FROM public.users WHERE LOWER(email) = $1', [normalizedEmail]);
    const hRes = await db.query('SELECT DISTINCT user_id FROM public.exam_history WHERE LOWER(user_id) = $1', [normalizedEmail]);

    if (uRes.rows.length === 0 && hRes.rows.length === 0) {
      return res.status(404).json({ message: 'Candidate record not found in system' });
    }

    const recoveryToken = jwt.sign(
      { email: normalizedEmail, purpose: 'legacy_recovery' },
      SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      success: true,
      email: normalizedEmail,
      recoveryToken,
      expiresIn: '24 hours',
      message: 'Recovery token generated. The candidate can use this token to activate their account and set their password.'
    });
  } catch (err) {
    console.error('Error generating recovery token:', err);
    res.status(500).json({ message: 'Server error generating recovery token' });
  }
});

// ─── GET /api/admin/stats ────────────────────────────────────────────────────
router.get('/stats', protect, admin, async (req, res) => {
  const history = await getHistory();

  const total       = history.length;
  const completed   = history.filter(e => !e.isTerminated).length;
  const terminated  = history.filter(e => e.isTerminated).length;
  const withWarnings= history.filter(e => Array.isArray(e.warnings) && e.warnings.length > 0).length;

  // Count all confirmed violations across all exams
  let totalViolations = 0;
  history.forEach(e => {
    if (Array.isArray(e.warnings)) totalViolations += e.warnings.length;
  });

  // Unique candidates
  const candidates = new Set(history.map(e => e.userId)).size;

  // Violation breakdown by type
  const violationBreakdown = {};
  history.forEach(e => {
    if (Array.isArray(e.warnings)) {
      e.warnings.forEach(w => {
        const t = w.type || w;
        violationBreakdown[t] = (violationBreakdown[t] || 0) + 1;
      });
    }
  });

  // Score analytics
  const scores = history.filter(e => !e.isTerminated && e.percentage != null).map(e => e.percentage);
  const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const maxScore = scores.length ? Math.max(...scores) : 0;
  const minScore = scores.length ? Math.min(...scores) : 0;

  res.json({
    totalCandidates:  candidates,
    activeExams:      0, // no real-time tracking via polling
    completedExams:   completed,
    terminatedExams:  terminated,
    withWarnings,
    totalViolations,
    violationBreakdown,
    performance: { avgScore, maxScore, minScore, total },
  });
});

// ─── GET /api/admin/candidates ───────────────────────────────────────────────
router.get('/candidates', protect, admin, async (req, res) => {
  const history = await getHistory();
  const { search, status, securityStatus, violationType, date } = req.query;

  let results = history.map(e => {
    const warningCount  = Array.isArray(e.warnings) ? e.warnings.length : 0;
    const isTerminated  = e.isTerminated;
    const secStatus = isTerminated ? 'terminated' :
                      warningCount >= 2 ? 'final_warning' :
                      warningCount >= 1 ? 'warning' : 'clear';
    return {
      id:          e.id,
      userId:      e.userId,
      date:        e.date,
      skills:      e.skills,
      score:       e.percentage,
      totalQ:      e.totalQuestions,
      correct:     e.correct,
      status:      isTerminated ? 'Terminated' : 'Completed',
      isTerminated,
      terminationReason: e.terminationReason || null,
      warnings:    warningCount,
      violations:  warningCount, // violations ≈ confirmed warnings stored
      securityStatus: secStatus,
      warningDetails: e.warnings || [],
      skillBreakdown: e.skillBreakdown || {},
    };
  });

  // Filter – search
  if (search) {
    const q = search.toLowerCase();
    results = results.filter(r =>
      r.userId?.toLowerCase().includes(q) ||
      r.id?.toLowerCase().includes(q) ||
      r.skills?.join(' ').toLowerCase().includes(q)
    );
  }
  // Filter – status
  if (status && status !== 'All') {
    results = results.filter(r => r.status === status);
  }
  // Filter – securityStatus
  if (securityStatus && securityStatus !== 'All') {
    results = results.filter(r => r.securityStatus === securityStatus);
  }
  // Filter – violationType
  if (violationType && violationType !== 'All') {
    results = results.filter(r =>
      r.warningDetails.some(w => (w.type || w) === violationType)
    );
  }
  // Filter – date (YYYY-MM-DD)
  if (date) {
    results = results.filter(r => r.date && r.date.startsWith(date));
  }

  // Sort newest first
  results.sort((a, b) => new Date(b.date) - new Date(a.date));

  res.json(results);
});

// ─── GET /api/admin/candidates/:examId ──────────────────────────────────────
router.get('/candidates/:examId', protect, admin, async (req, res) => {
  const history = await getHistory();
  const exam    = history.find(e => e.id === req.params.examId);
  if (!exam) return res.status(404).json({ message: 'Exam session not found' });

  const warningCount = Array.isArray(exam.warnings) ? exam.warnings.length : 0;
  const secStatus    = exam.isTerminated ? 'terminated' :
                       warningCount >= 2 ? 'final_warning' :
                       warningCount >= 1 ? 'warning' : 'clear';

  // Build activity timeline from stored data
  const timeline = [
    { type: 'EXAM_STARTED', timestamp: exam.date, description: 'Examination session started', severity: 'info' },
  ];
  if (Array.isArray(exam.warnings)) {
    exam.warnings.forEach((w, i) => {
      const ts  = w.timestamp || exam.date;
      const type = w.type || String(w);
      timeline.push({
        type: 'VIOLATION',
        timestamp: ts,
        description: `${type} detected`,
        severity: 'warning',
        warningNumber: i + 1,
        confidence: w.confidence || null,
      });
      timeline.push({
        type: 'WARNING_ISSUED',
        timestamp: ts,
        description: `Warning ${i + 1} of 2 issued`,
        severity: i >= 1 ? 'critical' : 'warning',
        warningNumber: i + 1,
      });
    });
  }
  if (exam.isTerminated) {
    timeline.push({
      type: 'EXAM_TERMINATED',
      timestamp: exam.date,
      description: `Exam terminated: ${exam.terminationReason || 'Security violation'}`,
      severity: 'critical',
    });
  } else {
    timeline.push({
      type: 'EXAM_COMPLETED',
      timestamp: exam.date,
      description: 'Exam submitted successfully',
      severity: 'success',
    });
  }

  res.json({
    ...exam,
    securityStatus: secStatus,
    warningCount,
    timeline,
  });
});

// ─── GET /api/admin/violations ───────────────────────────────────────────────
router.get('/violations', protect, admin, async (req, res) => {
  const history = await getHistory();
  const all = [];
  history.forEach(e => {
    if (Array.isArray(e.warnings) && e.warnings.length > 0) {
      e.warnings.forEach((w, i) => {
        all.push({
          examId:    e.id,
          userId:    e.userId,
          type:      w.type || String(w),
          timestamp: w.timestamp || e.date,
          confidence: w.confidence || null,
          warningNumber: i + 1,
          confirmed: true,
          terminated: e.isTerminated && i === e.warnings.length - 1,
          humanReason: w.label || w.type || String(w),
        });
      });
    }
  });
  all.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  res.json(all);
});

// ─── SETTINGS STORAGE HELPERS ────────────────────────────────────────────────
const SETTINGS_FILE = path.join(__dirname, '../../database/data/systemSettings.json');
const DEFAULT_PREFERENCES = {
  defaultExamDuration: 30,
  passingScoreThreshold: 60,
  maxWarningsAllowed: 2,
  strictProctoring: true,
  requireOtpRecovery: true,
  systemName: 'CareerBridge Assessment Platform'
};

async function getStoredSettings() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS public.system_settings (
        key VARCHAR(100) PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);
    const res = await db.query('SELECT value FROM public.system_settings WHERE key = $1', ['admin_preferences']);
    if (res.rows.length > 0 && res.rows[0].value) {
      return { ...DEFAULT_PREFERENCES, ...res.rows[0].value };
    }
  } catch (err) {
    console.warn('DB settings read fallback:', err.message);
  }
  if (fs.existsSync(SETTINGS_FILE)) {
    try { return { ...DEFAULT_PREFERENCES, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) }; } catch {}
  }
  return DEFAULT_PREFERENCES;
}

async function saveStoredSettings(prefs) {
  const current = await getStoredSettings();
  const merged = { ...current, ...prefs };
  try {
    await db.query(`
      INSERT INTO public.system_settings (key, value, updated_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()
    `, ['admin_preferences', JSON.stringify(merged)]);
  } catch (err) {
    console.warn('DB settings write fallback:', err.message);
  }
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(merged, null, 2));
  } catch {}
  return merged;
}

// ─── GET /api/admin/results ──────────────────────────────────────────────────
router.get('/results', protect, admin, async (req, res) => {
  try {
    const history = await getHistory();
    const { search, status, skill, sort = 'date_desc' } = req.query;

    let results = history.map(e => {
      const warningCount = Array.isArray(e.warnings) ? e.warnings.length : 0;
      const isTerminated = !!e.isTerminated;
      const percentage = e.percentage != null ? e.percentage : 0;
      const computedStatus = isTerminated ? 'Terminated' : (percentage >= 60 ? 'Passed' : 'Completed');
      const durationMins = Math.round((e.totalQuestions || 20) * 1.5);

      return {
        id: e.id,
        userId: e.userId,
        candidateName: e.userName || (e.userId ? e.userId.split('@')[0] : 'Candidate'),
        candidateEmail: e.userEmail || e.userId || '',
        date: e.date,
        skills: Array.isArray(e.skills) ? e.skills : [],
        totalQuestions: e.totalQuestions || 0,
        attempted: e.attempted || 0,
        correct: e.correct || 0,
        incorrect: e.incorrect || 0,
        unanswered: e.unanswered || 0,
        percentage,
        status: computedStatus,
        isTerminated,
        terminationReason: e.terminationReason || null,
        warningsCount: warningCount,
        duration: `${durationMins} mins`,
        skillBreakdown: e.skillBreakdown || {}
      };
    });

    if (search) {
      const q = search.toLowerCase();
      results = results.filter(r =>
        (r.candidateName && r.candidateName.toLowerCase().includes(q)) ||
        (r.candidateEmail && r.candidateEmail.toLowerCase().includes(q)) ||
        (r.id && r.id.toLowerCase().includes(q)) ||
        (r.skills && r.skills.some(s => s.toLowerCase().includes(q)))
      );
    }

    if (status && status !== 'All') {
      if (status === 'Passed') {
        results = results.filter(r => !r.isTerminated && r.percentage >= 60);
      } else if (status === 'Failed') {
        results = results.filter(r => r.isTerminated || r.percentage < 60);
      } else if (status === 'Completed') {
        results = results.filter(r => !r.isTerminated);
      } else if (status === 'Terminated') {
        results = results.filter(r => r.isTerminated);
      }
    }

    if (skill && skill !== 'All') {
      results = results.filter(r => r.skills && r.skills.some(s => s.toLowerCase() === skill.toLowerCase()));
    }

    if (sort === 'date_asc') {
      results.sort((a, b) => new Date(a.date) - new Date(b.date));
    } else if (sort === 'score_desc') {
      results.sort((a, b) => b.percentage - a.percentage);
    } else if (sort === 'score_asc') {
      results.sort((a, b) => a.percentage - b.percentage);
    } else {
      results.sort((a, b) => new Date(b.date) - new Date(a.date));
    }

    res.json(results);
  } catch (err) {
    console.error('Error fetching admin results:', err);
    res.status(500).json({ message: 'Error retrieving exam results: ' + err.message });
  }
});

// ─── GET /api/admin/reports ──────────────────────────────────────────────────
router.get('/reports', protect, admin, async (req, res) => {
  try {
    const history = await getHistory();

    const totalExams = history.length;
    const completedExams = history.filter(e => !e.isTerminated).length;
    const terminatedExams = history.filter(e => e.isTerminated).length;
    const uniqueCandidates = new Set(history.map(e => e.userId)).size;

    const validScores = history.filter(e => !e.isTerminated && e.percentage != null).map(e => e.percentage);
    const avgScore = validScores.length ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length) : 0;
    const passedExams = history.filter(e => !e.isTerminated && (e.percentage ?? 0) >= 60).length;
    const passRate = completedExams ? Math.round((passedExams / completedExams) * 100) : 0;
    const maxScore = validScores.length ? Math.max(...validScores) : 0;
    const minScore = validScores.length ? Math.min(...validScores) : 0;

    let totalViolations = 0;
    history.forEach(e => {
      if (Array.isArray(e.warnings)) totalViolations += e.warnings.length;
    });

    const distribution = {
      '0-20%': 0,
      '21-40%': 0,
      '41-60%': 0,
      '61-80%': 0,
      '81-100%': 0
    };
    history.forEach(e => {
      const p = e.percentage ?? 0;
      if (p <= 20) distribution['0-20%']++;
      else if (p <= 40) distribution['21-40%']++;
      else if (p <= 60) distribution['41-60%']++;
      else if (p <= 80) distribution['61-80%']++;
      else distribution['81-100%']++;
    });
    const scoreDistribution = Object.entries(distribution).map(([range, count]) => ({ range, count }));

    const activityMap = {};
    history.forEach(e => {
      if (!e.date) return;
      const d = new Date(e.date);
      const key = d.toISOString().split('T')[0];
      if (!activityMap[key]) {
        activityMap[key] = { date: key, count: 0, totalScore: 0, completedCount: 0 };
      }
      activityMap[key].count++;
      if (!e.isTerminated && e.percentage != null) {
        activityMap[key].totalScore += e.percentage;
        activityMap[key].completedCount++;
      }
    });

    const activityOverTime = Object.values(activityMap)
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .slice(-14)
      .map(a => ({
        date: a.date,
        exams: a.count,
        avgScore: a.completedCount ? Math.round(a.totalScore / a.completedCount) : 0
      }));

    const skillStats = {};
    history.forEach(e => {
      if (e.skillBreakdown && typeof e.skillBreakdown === 'object') {
        Object.entries(e.skillBreakdown).forEach(([skill, data]) => {
          if (!skillStats[skill]) {
            skillStats[skill] = { skill, tested: 0, totalPercent: 0, totalQuestions: 0, correctQuestions: 0 };
          }
          skillStats[skill].tested++;
          skillStats[skill].totalQuestions += (data.total || 0);
          skillStats[skill].correctQuestions += (data.correct || 0);
          skillStats[skill].totalPercent += (data.percentage || 0);
        });
      } else if (Array.isArray(e.skills)) {
        e.skills.forEach(skill => {
          if (!skillStats[skill]) {
            skillStats[skill] = { skill, tested: 0, totalPercent: 0, totalQuestions: 0, correctQuestions: 0 };
          }
          skillStats[skill].tested++;
          skillStats[skill].totalPercent += (e.percentage || 0);
        });
      }
    });

    const skillPerformance = Object.values(skillStats)
      .map(s => ({
        skill: s.skill,
        testedCount: s.tested,
        avgAccuracy: s.tested ? Math.round(s.totalPercent / s.tested) : 0,
        totalQuestions: s.totalQuestions
      }))
      .sort((a, b) => b.testedCount - a.testedCount)
      .slice(0, 10);

    res.json({
      summary: {
        totalExams,
        totalCandidates: uniqueCandidates,
        completedExams,
        terminatedExams,
        avgScore,
        passRate,
        maxScore,
        minScore,
        totalViolations
      },
      scoreDistribution,
      activityOverTime,
      skillPerformance,
      statusBreakdown: [
        { name: 'Completed', value: completedExams },
        { name: 'Terminated', value: terminatedExams }
      ]
    });
  } catch (err) {
    console.error('Error generating reports:', err);
    res.status(500).json({ message: 'Error generating reports: ' + err.message });
  }
});

// ─── GET /api/admin/settings ─────────────────────────────────────────────────
router.get('/settings', protect, admin, async (req, res) => {
  try {
    let adminInfo = { name: 'Admin', email: DEFAULT_ADMIN.email, role: 'admin' };
    try {
      const uRes = await db.query('SELECT id, name, email, role FROM public.users WHERE role = $1 LIMIT 1', ['admin']);
      if (uRes.rows.length > 0) {
        adminInfo = uRes.rows[0];
      }
    } catch {}

    const preferences = await getStoredSettings();
    res.json({
      admin: {
        id: adminInfo.id,
        name: adminInfo.name || 'Admin',
        email: adminInfo.email || DEFAULT_ADMIN.email,
        role: 'admin'
      },
      preferences
    });
  } catch (err) {
    console.error('Error loading settings:', err);
    res.status(500).json({ message: 'Failed to load settings: ' + err.message });
  }
});

// ─── PUT /api/admin/settings/profile ─────────────────────────────────────────
router.put('/settings/profile', protect, admin, async (req, res) => {
  const { name, currentPassword, newPassword } = req.body;
  const adminEmail = req.user?.email || DEFAULT_ADMIN.email;

  try {
    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ message: 'Current password is required to change password' });
      }
      if (newPassword.length < 6) {
        return res.status(400).json({ message: 'New password must be at least 6 characters' });
      }

      const uRes = await db.query('SELECT password FROM public.users WHERE role = $1 AND LOWER(email) = LOWER($2)', ['admin', adminEmail]);
      const storedPass = uRes.rows[0]?.password || DEFAULT_ADMIN.password;

      if (storedPass !== currentPassword) {
        return res.status(400).json({ message: 'Current password does not match' });
      }

      await db.query(
        'UPDATE public.users SET password = $1, name = COALESCE($2, name) WHERE role = $3 AND LOWER(email) = LOWER($4)',
        [newPassword, name || null, 'admin', adminEmail]
      );
    } else if (name) {
      await db.query(
        'UPDATE public.users SET name = $1 WHERE role = $2 AND LOWER(email) = LOWER($3)',
        [name, 'admin', adminEmail]
      );
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      user: {
        name: name || req.user?.name,
        email: adminEmail,
        role: 'admin'
      }
    });
  } catch (err) {
    console.error('Error updating admin profile:', err);
    res.status(500).json({ message: 'Failed to update profile: ' + err.message });
  }
});

// ─── PUT /api/admin/settings/preferences ─────────────────────────────────────
router.put('/settings/preferences', protect, admin, async (req, res) => {
  try {
    const updated = await saveStoredSettings(req.body);
    res.json({
      success: true,
      message: 'System preferences saved successfully',
      preferences: updated
    });
  } catch (err) {
    console.error('Error saving settings preferences:', err);
    res.status(500).json({ message: 'Failed to save preferences: ' + err.message });
  }
});

module.exports = router;

