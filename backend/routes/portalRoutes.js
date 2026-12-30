const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString, isValidDateString, toInt } = require('../middleware/validate');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

function allowedAudiencesForRole(role) {
  if (role === 'ADMIN') return ['ALL', 'ADMIN', 'HR_MANAGER', 'EMPLOYEE'];
  if (role === 'HR_MANAGER') return ['ALL', 'HR_MANAGER', 'EMPLOYEE'];
  return ['ALL', 'EMPLOYEE'];
}

// --- ANNOUNCEMENTS ---
router.get('/announcements', requireAuth, async (req, res, next) => {
  try {
    const allowed = allowedAudiencesForRole(req.user.role);
    const result = await db.query(
      `SELECT a.id, a.title, a.content, a.audience, a.priority, a.is_demo, a.created_at,
              u.full_name AS author_name
       FROM announcements a
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.audience = ANY($1)
       ORDER BY a.created_at DESC`,
      [allowed]
    );
    res.json({ announcements: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/announcements', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const title = cleanString(req.body.title, 200);
    const content = cleanString(req.body.content, 2000);
    const audience = cleanString(req.body.audience || 'ALL', 32).toUpperCase();
    const priority = cleanString(req.body.priority || 'NORMAL', 20).toUpperCase();

    if (title.length < 3 || content.length < 5) {
      return res.status(400).json({ error: 'Announcement title and content are required.' });
    }
    if (!['ALL', 'ADMIN', 'HR_MANAGER', 'EMPLOYEE'].includes(audience)) {
      return res.status(400).json({ error: 'Invalid audience.' });
    }
    if (!['NORMAL', 'IMPORTANT'].includes(priority)) {
      return res.status(400).json({ error: 'Invalid priority.' });
    }

    const resIns = await db.query(
      `INSERT INTO announcements (title, content, audience, priority, created_by, is_demo)
       VALUES ($1, $2, $3, $4, $5, FALSE) RETURNING *`,
      [title, content, audience, priority, req.user.id]
    );

    await createNotification({
      targetRole: audience,
      type: 'ANNOUNCEMENT',
      title: `Announcement: ${title}`,
      message: content.slice(0, 140),
      linkSection: 'announcements'
    });

    res.status(201).json({ message: 'Announcement published.', announcement: resIns.rows[0] });
  } catch (err) {
    next(err);
  }
});

// --- MEETINGS ---
router.get('/meetings', requireAuth, async (req, res, next) => {
  try {
    const allowed = allowedAudiencesForRole(req.user.role);
    const result = await db.query(
      `SELECT m.*, u.full_name AS organizer_name, d.name AS department_name
       FROM meetings m
       LEFT JOIN users u ON u.id = m.organizer_id
       LEFT JOIN departments d ON d.id = m.department_id
       WHERE m.audience = ANY($1)
       ORDER BY m.meeting_date ASC, m.start_time ASC`,
      [allowed]
    );
    res.json({ meetings: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/meetings', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const title = cleanString(req.body.title, 200);
    const description = cleanString(req.body.description || '', 1000);
    const meetingDate = cleanString(req.body.meetingDate, 16);
    const startTime = cleanString(req.body.startTime, 16);
    const endTime = cleanString(req.body.endTime, 16);
    const locationOrLink = cleanString(req.body.locationOrLink, 255);
    const audience = cleanString(req.body.audience || 'ALL', 32).toUpperCase();

    if (title.length < 3 || !isValidDateString(meetingDate) || !startTime || !endTime || !locationOrLink) {
      return res.status(400).json({ error: 'Title, valid date, times, and meeting link/location are required.' });
    }
    if (!['ALL', 'ADMIN', 'HR_MANAGER', 'EMPLOYEE'].includes(audience)) {
      return res.status(400).json({ error: 'Invalid audience.' });
    }

    const resIns = await db.query(
      `INSERT INTO meetings (title, description, meeting_date, start_time, end_time, location_or_link, organizer_id, audience, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE) RETURNING *`,
      [title, description, meetingDate, startTime, endTime, locationOrLink, req.user.id, audience]
    );

    res.status(201).json({ message: 'Meeting scheduled.', meeting: resIns.rows[0] });
  } catch (err) {
    next(err);
  }
});

// --- DOCUMENTS (authorized by role) ---
router.get('/documents', requireAuth, async (req, res, next) => {
  try {
    const allowed = allowedAudiencesForRole(req.user.role);
    const result = await db.query(
      `SELECT doc.id, doc.title, doc.category, doc.description, doc.content_summary,
              doc.access_role, doc.is_demo, doc.created_at, u.full_name AS uploaded_by_name
       FROM documents doc
       LEFT JOIN users u ON u.id = doc.uploaded_by
       WHERE doc.access_role = ANY($1)
       ORDER BY doc.created_at DESC`,
      [allowed]
    );
    res.json({ documents: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/documents', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const title = cleanString(req.body.title, 200);
    const category = cleanString(req.body.category, 80);
    const description = cleanString(req.body.description || '', 500);
    const contentSummary = cleanString(req.body.contentSummary, 4000);
    const accessRole = cleanString(req.body.accessRole || 'ALL', 32).toUpperCase();

    if (title.length < 3 || !category || contentSummary.length < 10) {
      return res.status(400).json({ error: 'Title, category, and document content are required.' });
    }
    if (!['ALL', 'ADMIN', 'HR_MANAGER', 'EMPLOYEE'].includes(accessRole)) {
      return res.status(400).json({ error: 'Invalid access role.' });
    }
    if (req.user.role === 'HR_MANAGER' && accessRole === 'ADMIN') {
      return res.status(403).json({ error: 'HR Managers cannot create Admin-restricted documents.' });
    }

    const resIns = await db.query(
      `INSERT INTO documents (title, category, description, content_summary, access_role, uploaded_by, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE) RETURNING *`,
      [title, category, description, contentSummary, accessRole, req.user.id]
    );

    res.status(201).json({ message: 'Document published.', document: resIns.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/documents/:id/download', requireAuth, async (req, res, next) => {
  try {
    const docId = toInt(req.params.id);
    if (!docId) return res.status(400).json({ error: 'Invalid document ID.' });

    const docRes = await db.query('SELECT * FROM documents WHERE id = $1', [docId]);
    if (docRes.rows.length === 0) return res.status(404).json({ error: 'Document not found.' });

    const doc = docRes.rows[0];
    const allowed = allowedAudiencesForRole(req.user.role);
    if (!allowed.includes(doc.access_role)) {
      return res.status(403).json({ error: 'Access denied. You are not authorized to access this document.' });
    }

    const safeFilename = doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `document-${doc.id}`;
    const body = [
      `P18 BUSINESS & EMPLOYEE MANAGEMENT SYSTEM - AUTHORIZED DOCUMENT`,
      `================================================================`,
      `Title: ${doc.title}`,
      `Category: ${doc.category}`,
      `Access Level: ${doc.access_role}`,
      `Demo Record: ${doc.is_demo ? 'YES (Sample placeholder content)' : 'NO'}`,
      `----------------------------------------------------------------`,
      `Description: ${doc.description}`,
      ``,
      doc.content_summary
    ].join('\n');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.txt"`);
    res.send(body);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
