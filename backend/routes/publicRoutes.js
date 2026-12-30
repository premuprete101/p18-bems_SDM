const express = require('express');
const db = require('../config/db');
const { createRateLimiter } = require('../middleware/rateLimit');
const { cleanString, isValidEmail } = require('../middleware/validate');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

const contactLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many messages submitted. Please wait before sending another inquiry.'
});

router.get('/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({
      status: 'ok',
      service: 'P18 Business & Employee Management System',
      database: db.getDbMode(),
      timestamp: new Date().toISOString()
    });
  } catch {
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

router.post('/contact', contactLimiter, async (req, res, next) => {
  try {
    const fullName = cleanString(req.body.fullName, 150);
    const email = cleanString(req.body.email, 255).toLowerCase();
    const company = cleanString(req.body.company || '', 150);
    const subject = cleanString(req.body.subject, 200);
    const message = cleanString(req.body.message, 2500);

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (subject.length < 3) {
      return res.status(400).json({ error: 'Please provide a clear subject.' });
    }
    if (message.length < 10) {
      return res.status(400).json({ error: 'Please enter a message with at least 10 characters.' });
    }

    const result = await db.query(
      `INSERT INTO contact_inquiries (full_name, email, company, subject, message)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
      [fullName, email, company, subject, message]
    );

    await createNotification({
      targetRole: 'ADMIN',
      type: 'BUSINESS_ALERT',
      title: `New Contact Inquiry: ${subject}`,
      message: `${fullName} (${email}) submitted a message via the public contact form.`,
      linkSection: 'overview'
    });

    res.status(201).json({
      message: 'Thank you. Your inquiry has been received and stored securely.',
      inquiryId: result.rows[0].id
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
