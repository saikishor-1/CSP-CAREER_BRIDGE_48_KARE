const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
  getOrGenerateLearningPlan,
  startRoleModule,
  updateModuleTopicProgress,
  updateRoleModuleProgress,
  accessRoleModule,
  getAvailableRoles
} = require('../services/learningPlanService');

const router = express.Router();

/**
 * GET /api/learning-plan
 * Retrieves (or generates if needed) the personalized learning plan for the authenticated user.
 * Restores the user's previously selected targetRole across page refreshes if role query param is omitted.
 */
router.get('/', protect, async (req, res) => {
  try {
    const requestedRole = req.query.role || null;
    const examId = req.query.examId || null;
    const forceRefresh = req.query.refresh === 'true';

    const plan = await getOrGenerateLearningPlan({
      userId: req.user.id,
      userEmail: req.user.email,
      requestedRole,
      examId,
      forceRefresh
    });

    res.json(plan);
  } catch (err) {
    console.error('Error in GET /api/learning-plan:', err);
    res.status(500).json({ message: 'Failed to load personalized learning plan', error: err.message });
  }
});

/**
 * POST /api/learning-plan/select-role
 * Switches the user's Target Job Role, persists the selection in DB,
 * and returns the role-specific roadmap, recalculated readiness, and separate progress.
 */
router.post('/select-role', protect, async (req, res) => {
  try {
    const { targetRole, examId, forceRefresh } = req.body;
    if (!targetRole) {
      return res.status(400).json({ message: 'targetRole is required' });
    }

    const plan = await getOrGenerateLearningPlan({
      userId: req.user.id,
      userEmail: req.user.email,
      requestedRole: targetRole,
      examId: examId || null,
      forceRefresh: !!forceRefresh
    });

    res.json(plan);
  } catch (err) {
    console.error('Error in POST /api/learning-plan/select-role:', err);
    res.status(500).json({ message: 'Failed to switch target role', error: err.message });
  }
});

/**
 * GET /api/learning-plan/module/:moduleId
 * Validates direct URL/API access to a specific module. Rejects locked modules with HTTP 403.
 */
router.get('/module/:moduleId', protect, async (req, res) => {
  try {
    const { moduleId } = req.params;
    const requestedRole = req.query.role || null;

    const result = await accessRoleModule({
      userId: req.user.id,
      userEmail: req.user.email,
      requestedRole,
      moduleId
    });

    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      message: err.message || 'Unable to access module',
      code: err.code || 'MODULE_ACCESS_ERROR'
    });
  }
});

/**
 * POST /api/learning-plan/module/start
 * Transitions an unlocked Available module to In Progress. Rejects locked modules (403).
 */
router.post('/module/start', protect, async (req, res) => {
  try {
    const { targetRole, moduleKey, skillName, moduleId } = req.body;
    if (!targetRole || (!moduleKey && !moduleId)) {
      return res.status(400).json({ message: 'targetRole and moduleKey (or moduleId) are required' });
    }

    const updated = await startRoleModule({
      userId: req.user.id,
      targetRole,
      moduleKey,
      skillName,
      moduleId
    });

    res.json({ success: true, ...updated });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      message: err.message || 'Failed to start module',
      code: err.code || 'START_MODULE_ERROR'
    });
  }
});

/**
 * POST /api/learning-plan/module/topic
 * Tracks completion of an individual topic inside an In Progress unlocked module.
 */
router.post('/module/topic', protect, async (req, res) => {
  try {
    const { targetRole, moduleKey, topicIndex, completed } = req.body;
    if (!targetRole || !moduleKey || topicIndex === undefined) {
      return res.status(400).json({ message: 'targetRole, moduleKey, and topicIndex are required' });
    }

    const updated = await updateModuleTopicProgress({
      userId: req.user.id,
      targetRole,
      moduleKey,
      topicIndex,
      completed: !!completed
    });

    res.json({ success: true, ...updated });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      message: err.message || 'Failed to update topic progress',
      code: err.code || 'TOPIC_PROGRESS_ERROR'
    });
  }
});

/**
 * POST /api/learning-plan/progress
 * Marks a module Completed strictly for the specified targetRole,
 * enforcing sequential unlocking and topic completion requirements.
 */
router.post('/progress', protect, async (req, res) => {
  try {
    const { targetRole, moduleKey, completed } = req.body;
    if (!targetRole || !moduleKey) {
      return res.status(400).json({ message: 'targetRole and moduleKey are required' });
    }

    const updated = await updateRoleModuleProgress({
      userId: req.user.id,
      targetRole,
      moduleKey,
      completed: !!completed
    });

    res.json({ success: true, ...updated });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      message: err.message || 'Failed to update learning progress',
      code: err.code || 'MODULE_PROGRESS_ERROR'
    });
  }
});

/**
 * GET /api/learning-plan/roles
 * Lists available career roles and their core required skills.
 */
router.get('/roles', protect, (req, res) => {
  res.json({ roles: getAvailableRoles() });
});

module.exports = router;
