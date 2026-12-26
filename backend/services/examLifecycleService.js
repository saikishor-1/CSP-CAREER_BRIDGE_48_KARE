const db = require('../db');
const crypto = require('crypto');

/**
 * Creates a staged exam session for an authenticated student during /api/exam/generate.
 * Enforces transaction-level concurrency via pg_advisory_xact_lock.
 */
async function createStagedExam(userId, userEmail, questions, skills) {
  if (!userId) throw new Error('Authenticated user ID is required');
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error('Valid questions array is required to stage an exam');
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Transaction-level lock on canonical user ID
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

    // 2. Check for existing active unexpired session
    const activeCheck = await client.query(`
      SELECT id, started_at, expires_at 
      FROM public.active_exam_sessions
      WHERE (user_id = $1 OR LOWER(user_email) = LOWER($2))
        AND status = 'active'
        AND expires_at > NOW()
    `, [userId, userEmail]);

    if (activeCheck.rows.length > 0) {
      const err = new Error('An active exam session is already in progress for this account');
      err.statusCode = 409;
      throw err;
    }

    // 3. Clean up any expired or abandoned previous sessions
    await client.query(`
      UPDATE public.active_exam_sessions
      SET status = 'expired', ended_at = NOW()
      WHERE (user_id = $1 OR LOWER(user_email) = LOWER($2))
        AND (
          (status = 'active' AND expires_at <= NOW())
          OR (status = 'staged' AND expires_at <= NOW())
        )
    `, [userId, userEmail]);

    // 4. Create new staged session
    const examReferenceId = 'exam_ref_' + crypto.randomUUID();
    const questionIds = questions.map(q => q.questionId || q.id || q.questionKey || 'q');

    await client.query(`
      INSERT INTO public.active_exam_sessions (
        id, user_id, user_email, questions_count, question_ids, skills,
        expires_at, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, NOW() + interval '15 minutes', 'staged', NOW())
    `, [
      examReferenceId,
      userId,
      userEmail,
      questions.length,
      JSON.stringify(questionIds),
      JSON.stringify(skills || [])
    ]);

    await client.query('COMMIT');
    return examReferenceId;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Authoritatively starts the exam when student enters fullscreen and begins.
 * Validates the genuine server-generated exam reference.
 */
async function startExam(userId, userEmail, examReferenceId) {
  if (!userId) throw new Error('Authenticated user ID is required');
  if (!examReferenceId) throw new Error('Server exam reference ID is required');

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Transaction-level lock
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

    // 2. Look up the staged exam
    const stagedRes = await client.query(`
      SELECT id, questions_count, skills, expires_at, status
      FROM public.active_exam_sessions
      WHERE id = $1 AND user_id = $2
      FOR UPDATE
    `, [examReferenceId, userId]);

    if (stagedRes.rows.length === 0) {
      const err = new Error('Invalid or unverified exam session reference');
      err.statusCode = 400;
      throw err;
    }

    const session = stagedRes.rows[0];

    // Check if already active (e.g. reload of active session)
    if (session.status === 'active') {
      await client.query('COMMIT');
      return {
        success: true,
        sessionId: session.id,
        status: 'active',
        expiresAt: session.expires_at
      };
    }

    if (session.status !== 'staged') {
      const err = new Error(`Cannot start exam session with status '${session.status}'`);
      err.statusCode = 400;
      throw err;
    }

    if (new Date(session.expires_at) <= new Date()) {
      const err = new Error('Staged exam session has expired. Please generate a new assessment.');
      err.statusCode = 410;
      throw err;
    }

    // 3. Fetch system settings for duration limit
    let defaultDurationMinutes = 30;
    try {
      const settingsRes = await client.query(
        "SELECT value FROM public.system_settings WHERE key = 'admin_preferences'"
      );
      if (settingsRes.rows.length > 0 && settingsRes.rows[0].value?.defaultExamDuration) {
        defaultDurationMinutes = Number(settingsRes.rows[0].value.defaultExamDuration);
      }
    } catch (e) {
      // fallback to 30 min
    }

    // 4. Calculate authoritative duration:
    // 60s per question + 120s buffer, capped by system setting
    const questionTimeSeconds = (session.questions_count * 60) + 120;
    const maxSystemSeconds = defaultDurationMinutes * 60;
    const durationSeconds = Math.min(maxSystemSeconds, questionTimeSeconds);

    // 5. Update session to active
    const updateRes = await client.query(`
      UPDATE public.active_exam_sessions
      SET 
        status = 'active',
        started_at = NOW(),
        expires_at = NOW() + ($1 || ' seconds')::interval
      WHERE id = $2
      RETURNING id, started_at, expires_at
    `, [durationSeconds, examReferenceId]);

    await client.query('COMMIT');

    const updated = updateRes.rows[0];
    return {
      success: true,
      sessionId: updated.id,
      startedAt: updated.started_at,
      expiresAt: updated.expires_at,
      durationSeconds
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Submit or terminate an active exam session.
 */
async function submitExamSession(userId, userEmail, examReferenceId, isTerminated = false) {
  const targetStatus = isTerminated ? 'terminated' : 'submitted';

  const res = await db.query(`
    UPDATE public.active_exam_sessions
    SET status = $1, ended_at = NOW()
    WHERE (id = $2 OR (user_id = $3 AND status = 'active'))
    RETURNING id, status, ended_at
  `, [targetStatus, examReferenceId || '', userId]);

  return res.rows[0] || null;
}

/**
 * Check if the user is currently in an authoritative active exam state.
 */
async function isExamActive(userId, userEmail) {
  if (!userId) return false;

  const res = await db.query(`
    SELECT id, started_at, expires_at
    FROM public.active_exam_sessions
    WHERE (user_id = $1 OR LOWER(user_email) = LOWER($2))
      AND status = 'active'
      AND expires_at > NOW()
  `, [userId, userEmail || '']);

  if (res.rows.length > 0) {
    return { active: true, session: res.rows[0] };
  }

  // Clean up any stale active sessions that are past expiry
  await db.query(`
    UPDATE public.active_exam_sessions
    SET status = 'expired', ended_at = NOW()
    WHERE (user_id = $1 OR LOWER(user_email) = LOWER($2))
      AND status = 'active'
      AND expires_at <= NOW()
  `, [userId, userEmail || '']);

  return { active: false };
}

module.exports = {
  createStagedExam,
  startExam,
  submitExamSession,
  isExamActive
};
