const db = require('../config/db');

async function createNotification({
  userId = null,
  targetRole = 'ALL',
  type = 'ANNOUNCEMENT',
  title,
  message,
  linkSection = 'overview',
  isDemo = false
}) {
  await db.query(
    `INSERT INTO notifications (user_id, target_role, type, title, message, is_read, link_section, is_demo)
     VALUES ($1, $2, $3, $4, $5, FALSE, $6, $7)`,
    [userId, targetRole, type, title.slice(0, 200), message, linkSection, Boolean(isDemo)]
  );
}

module.exports = { createNotification };
