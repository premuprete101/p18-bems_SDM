const jwt = require('jsonwebtoken');
const db = require('../config/db');
const env = require('../config/env');
const { extractToken } = require('./auth');
const { runMigrations } = require('../migrations/runner');

const ready = new Map();

// Business code login form se ya signed token se aata hai, kabhi bhi bina jaanch ke nahi
module.exports = async function tenant(req, res, next) {
  try {
    if (req.path.startsWith('/public')) return next();
    let slug = '';
    if (req.path === '/auth/login') {
      slug = String((req.body && req.body.business) || '').trim().toLowerCase();
    } else {
      const token = extractToken(req);
      if (token) {
        try { slug = jwt.verify(token, env.jwtSecret).biz || ''; } catch { /* requireAuth 401 dega */ }
      }
    }
    if (!slug) return next();
    if (!(await db.businessExists(slug))) return res.status(401).json({ error: 'Business code sahi nahi hai.' });
    if (!ready.has(slug)) ready.set(slug, db.runAsBusiness(slug, runMigrations));
    try { await ready.get(slug); } catch (e) { ready.delete(slug); throw e; }
    db.runAsBusiness(slug, next);
  } catch (err) {
    next(err);
  }
};
