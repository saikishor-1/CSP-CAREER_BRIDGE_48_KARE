const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { isExamActive } = require('../services/examLifecycleService');
const { processStudentChatMessage } = require('../services/chatbotService');

const router = express.Router();

// Per-user sliding window rate limiter: 20 messages per minute per authenticated user
const userMessageTimestamps = new Map();
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_MESSAGE_CHARS = 2000;

function checkUserRateLimit(userId) {
  const now = Date.now();
  const prev = userMessageTimestamps.get(userId) || [];
  const recent = prev.filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    userMessageTimestamps.set(userId, recent);
    return false;
  }
  recent.push(now);
  userMessageTimestamps.set(userId, recent);
  return true;
}

/**
 * Chatbot query endpoint:
 * 1. Authenticates student exclusively via protect middleware (ignores any client-supplied user/student IDs)
 * 2. Enforces per-user rate limit and message length limit
 * 3. Enforces authoritative active-exam lockdown guard (before and after processing)
 * 4. Delegates to intent-aware, RLS-isolated chatbotService
 */
router.post('/message', protect, async (req, res) => {
  const { message, history } = req.body;
  // Strictly derived from verified auth token/session — never from req.body
  const userId = req.user.id;
  const userEmail = req.user.email;
  const userRole = req.user.role || 'student';

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    return res.status(400).json({ message: 'Message text is required' });
  }

  if (message.trim().length > MAX_MESSAGE_CHARS) {
    return res.status(400).json({
      message: `Message exceeds the ${MAX_MESSAGE_CHARS}-character limit. Please shorten your question.`
    });
  }

  if (!checkUserRateLimit(userId)) {
    return res.status(429).json({
      message: 'You are sending messages too quickly. Please wait a minute before trying again.'
    });
  }

  try {
    // 1. Pre-request authoritative Active Exam Lockdown Guard
    const examStateBefore = await isExamActive(userId, userEmail);
    if (examStateBefore.active) {
      return res.status(403).json({
        activeExamLockdown: true,
        message: 'Chatbot assistance is strictly suspended during an active exam session. Please complete your assessment first.',
        sessionId: examStateBefore.session?.id,
        expiresAt: examStateBefore.session?.expires_at
      });
    }

    // 2. Process query using RLS-scoped student data & relevance-filtered RAG retrieval
    const safeHistory = Array.isArray(history) ? history.slice(-6) : [];
    const result = await processStudentChatMessage({
      userId,
      userEmail,
      userRole,
      message: message.trim(),
      history: safeHistory
    });

    // 3. Re-check exam status after processing to close mid-request exam-start race
    const examStateAfter = await isExamActive(userId, userEmail);
    if (examStateAfter.active) {
      return res.status(403).json({
        activeExamLockdown: true,
        message: 'Chatbot assistance is strictly suspended during an active exam session. Please complete your assessment first.',
        sessionId: examStateAfter.session?.id,
        expiresAt: examStateAfter.session?.expires_at
      });
    }

    res.json({
      success: true,
      reply: result.reply,
      isLiveLlm: result.isLiveLlm,
      modelUsed: result.modelUsed,
      sources: result.sources,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('Chatbot error:', err.message);
    res.status(500).json({
      message: 'Unable to process your request right now. Please try again in a moment.'
    });
  }
});

/**
 * Check active exam status for current user (used by frontend badge / widget)
 */
router.get('/status', protect, async (req, res) => {
  try {
    const examState = await isExamActive(req.user.id, req.user.email);
    res.json(examState);
  } catch (err) {
    res.status(500).json({ message: 'Error checking exam status' });
  }
});

module.exports = router;
