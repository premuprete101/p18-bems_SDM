const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString, isValidDateString, toInt } = require('../middleware/validate');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const statusFilter = cleanString(req.query.status || '', 24).toUpperCase();
    const params = [];
    const conds = [];

    if (req.user.role === 'EMPLOYEE') {
      params.push(req.user.employeeId);
      conds.push(`lr.employee_id = $${params.length}`);
    }

    if (statusFilter && ['PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter)) {
      params.push(statusFilter);
      conds.push(`lr.status = $${params.length}`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const result = await db.query(
      `SELECT lr.id, lr.employee_id, lr.leave_type, lr.start_date, lr.end_date, lr.days_count,
              lr.reason, lr.status, lr.review_note, lr.reviewed_at, lr.is_demo, lr.created_at,
              e.employee_code, u.full_name, d.name AS department_name,
              rev.full_name AS reviewed_by_name
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       JOIN users u ON u.id = e.user_id
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN users rev ON rev.id = lr.reviewed_by
       ${where}
       ORDER BY CASE WHEN lr.status = 'PENDING' THEN 0 ELSE 1 END, lr.created_at DESC`,
      params
    );

    res.json({ leaves: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    if (!req.user.employeeId) {
      return res.status(400).json({ error: 'Employee profile required to submit leave requests.' });
    }

    const leaveType = cleanString(req.body.leaveType, 40).toUpperCase();
    const startDate = cleanString(req.body.startDate, 16);
    const endDate = cleanString(req.body.endDate, 16);
    const reason = cleanString(req.body.reason, 1000);

    if (!['ANNUAL', 'SICK', 'CASUAL', 'UNPAID', 'OTHER'].includes(leaveType)) {
      return res.status(400).json({ error: 'Invalid leave type selected.' });
    }
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
      return res.status(400).json({ error: 'Valid start and end dates (YYYY-MM-DD) are required.' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date.' });
    }
    if (reason.length < 5) {
      return res.status(400).json({ error: 'Please provide a brief reason (at least 5 characters).' });
    }

    const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${endDate}T00:00:00Z`).getTime();
    const daysCount = Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;

    const inserted = await db.query(
      `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days_count, reason, status, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', FALSE)
       RETURNING id, leave_type, start_date, end_date, days_count, status, created_at`,
      [req.user.employeeId, leaveType, startDate, endDate, daysCount, reason]
    );

    await createNotification({
      targetRole: 'HR_MANAGER',
      type: 'LEAVE',
      title: `New Leave Request from ${req.user.fullName}`,
      message: `${leaveType} leave (${daysCount} day(s), ${startDate} to ${endDate}) awaits review.`,
      linkSection: 'leaves'
    });

    res.status(201).json({
      message: 'Leave request submitted successfully.',
      leave: inserted.rows[0]
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/review', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const leaveId = toInt(req.params.id);
    if (!leaveId) return res.status(400).json({ error: 'Invalid leave request ID.' });

    const decision = cleanString(req.body.status, 24).toUpperCase();
    const reviewNote = cleanString(req.body.reviewNote || '', 500);

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
    }

    const existingRes = await db.query(
      `SELECT lr.id, lr.employee_id, lr.status, lr.start_date, lr.end_date, lr.leave_type, e.user_id
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       WHERE lr.id = $1`,
      [leaveId]
    );

    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Leave request not found.' });
    }

    const leave = existingRes.rows[0];
    if (leave.status !== 'PENDING') {
      return res.status(400).json({ error: `This leave request has already been ${leave.status.toLowerCase()}.` });
    }
    if (req.user.role === 'HR_MANAGER' && leave.user_id === req.user.id) {
      return res.status(403).json({ error: 'HR Managers cannot approve or reject their own leave request.' });
    }

    await db.query(
      `UPDATE leave_requests
       SET status = $1, reviewed_by = $2, review_note = $3, reviewed_at = NOW()
       WHERE id = $4`,
      [decision, req.user.id, reviewNote, leaveId]
    );

    await createNotification({
      userId: leave.user_id,
      targetRole: 'EMPLOYEE',
      type: 'LEAVE',
      title: `Leave Request ${decision === 'APPROVED' ? 'Approved' : 'Rejected'}`,
      message: `Your ${leave.leave_type} leave (${leave.start_date} to ${leave.end_date}) was ${decision.toLowerCase()} by ${req.user.fullName}.`,
      linkSection: 'leaves'
    });

    res.json({ message: `Leave request ${decision.toLowerCase()}.`, status: decision });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
