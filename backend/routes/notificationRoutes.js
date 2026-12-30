const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { toInt } = require('../middleware/validate');

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT id, user_id, target_role, type, title, message, is_read, link_section, is_demo, created_at
       FROM notifications
       WHERE user_id = $1 OR (user_id IS NULL AND target_role IN ('ALL', $2))
       ORDER BY is_read ASC, created_at DESC
       LIMIT 40`,
      [req.user.id, req.user.role]
    );

    const unreadCount = result.rows.filter((n) => !n.is_read).length;
    res.json({ notifications: result.rows, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/read-all', requireAuth, async (req, res, next) => {
  try {
    await db.query(
      `UPDATE notifications SET is_read = TRUE
       WHERE user_id = $1 OR (user_id IS NULL AND target_role IN ('ALL', $2))`,
      [req.user.id, req.user.role]
    );
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid notification ID.' });

    const upd = await db.query(
      `UPDATE notifications SET is_read = TRUE
       WHERE id = $1 AND (user_id = $2 OR (user_id IS NULL AND target_role IN ('ALL', $3)))
       RETURNING id`,
      [id, req.user.id, req.user.role]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
