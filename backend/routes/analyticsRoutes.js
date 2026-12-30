const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { computeBusinessIntelligence } = require('../services/analyticsService');

const router = express.Router();

router.get('/insights', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const insights = await computeBusinessIntelligence({ role: req.user.role });
    res.json(insights);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
