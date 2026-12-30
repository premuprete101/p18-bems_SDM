const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const db = require('../config/db');

function parseCookies(cookieHeader = '') {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.p18_token) {
    return cookies.p18_token;
  }
  return null;
}

function signAccessToken(user) {
  const jti = crypto.randomUUID();
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
      jti,
      biz: db.currentBusiness()
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtSecret);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    }

    if (decoded.jti) {
      const revoked = await db.query('SELECT jti FROM revoked_tokens WHERE jti = $1', [decoded.jti]);
      if (revoked.rows.length > 0) {
        return res.status(401).json({ error: 'Session has been logged out. Please log in again.' });
      }
    }

    const userRes = await db.query(
      `SELECT u.id, u.email, u.role, u.full_name, u.is_active,
              e.id AS employee_id, e.employee_code, e.department_id, e.job_title, e.status AS employee_status,
              d.name AS department_name
       FROM users u
       LEFT JOIN employees e ON e.user_id = u.id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE u.id = $1`,
      [decoded.sub]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'User account not found.' });
    }

    const account = userRes.rows[0];
    if (!account.is_active || account.employee_status === 'INACTIVE') {
      return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
    }

    req.user = {
      id: account.id,
      email: account.email,
      role: account.role,
      fullName: account.full_name,
      employeeId: account.employee_id || null,
      employeeCode: account.employee_code || null,
      departmentId: account.department_id || null,
      departmentName: account.department_name || null,
      jobTitle: account.job_title || null
    };
    req.tokenMeta = {
      jti: decoded.jti || null,
      exp: decoded.exp || null
    };

    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Access denied. You do not have permission to perform this action.'
      });
    }
    next();
  };
}

module.exports = {
  extractToken,
  signAccessToken,
  requireAuth,
  requireRole
};
