const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const env = require('../config/env');
const { signAccessToken, requireAuth } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const { cleanString, isValidEmail } = require('../middleware/validate');

const router = express.Router();

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many login attempts. Please wait a few minutes and try again.'
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const email = cleanString(req.body.email, 255).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Please provide a valid email address and password.' });
    }

    const result = await db.query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.full_name, u.is_active,
              e.id AS employee_id, e.employee_code, e.department_id, e.job_title, e.status AS employee_status,
              d.name AS department_name
       FROM users u
       LEFT JOIN employees e ON e.user_id = u.id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE LOWER(u.email) = $1`,
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (!user.is_active || user.employee_status === 'INACTIVE') {
      return res.status(403).json({ error: 'Your account is currently deactivated. Contact an administrator.' });
    }

    await db.query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [user.id]);

    const token = signAccessToken(user);

    res.cookie('p18_token', token, {
      httpOnly: true,
      sameSite: env.isProd ? 'none' : 'lax',
      secure: env.isProd,
      maxAge: 8 * 60 * 60 * 1000
    });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.full_name,
        employeeId: user.employee_id || null,
        employeeCode: user.employee_code || null,
        departmentId: user.department_id || null,
        departmentName: user.department_name || null,
        jobTitle: user.job_title || null
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    if (req.tokenMeta && req.tokenMeta.jti) {
      const expiresAt = req.tokenMeta.exp
        ? new Date(req.tokenMeta.exp * 1000).toISOString()
        : new Date(Date.now() + 8 * 3600 * 1000).toISOString();

      await db.query(
        'INSERT INTO revoked_tokens (jti, expires_at) VALUES ($1, $2) ON CONFLICT (jti) DO NOTHING',
        [req.tokenMeta.jti, expiresAt]
      );
    }

    res.clearCookie('p18_token', {
      httpOnly: true,
      sameSite: env.isProd ? 'none' : 'lax',
      secure: env.isProd
    });

    res.json({ message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'Current password and a new password of at least 8 characters are required.' });
    }

    const resUser = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const valid = await bcrypt.compare(currentPassword, resUser.rows[0].password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, req.user.id]);
    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
