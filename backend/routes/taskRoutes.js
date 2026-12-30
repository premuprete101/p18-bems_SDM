const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString, isValidDateString, toInt, toNumber } = require('../middleware/validate');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const statusFilter = cleanString(req.query.status || '', 24).toUpperCase();
    const params = [];
    const conds = [];

    if (req.user.role === 'EMPLOYEE') {
      params.push(req.user.employeeId);
      conds.push(`t.assigned_to = $${params.length}`);
    }
    if (statusFilter && ['TODO', 'IN_PROGRESS', 'REVIEW', 'COMPLETED'].includes(statusFilter)) {
      params.push(statusFilter);
      conds.push(`t.status = $${params.length}`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const result = await db.query(
      `SELECT t.id, t.title, t.description, t.assigned_to, t.priority, t.status,
              t.progress_percent, t.due_date, t.daily_update_note, t.is_demo, t.created_at, t.updated_at,
              e.employee_code, u.full_name AS assignee_name,
              ab.full_name AS assigned_by_name
       FROM tasks t
       JOIN employees e ON e.id = t.assigned_to
       JOIN users u ON u.id = e.user_id
       LEFT JOIN users ab ON ab.id = t.assigned_by
       ${where}
       ORDER BY CASE WHEN t.status = 'COMPLETED' THEN 1 ELSE 0 END, t.due_date ASC, t.id DESC`,
      params
    );

    res.json({ tasks: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const title = cleanString(req.body.title, 200);
    const description = cleanString(req.body.description || '', 1500);
    const assignedTo = toInt(req.body.assignedTo);
    const priority = cleanString(req.body.priority || 'MEDIUM', 20).toUpperCase();
    const dueDate = cleanString(req.body.dueDate, 16);

    if (title.length < 3) return res.status(400).json({ error: 'Task title must be at least 3 characters.' });
    if (!assignedTo) return res.status(400).json({ error: 'Please select an employee to assign.' });
    if (!['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority)) {
      return res.status(400).json({ error: 'Invalid priority.' });
    }
    if (!isValidDateString(dueDate)) return res.status(400).json({ error: 'Valid due date (YYYY-MM-DD) is required.' });

    const empRes = await db.query('SELECT id, user_id FROM employees WHERE id = $1 AND status != \'INACTIVE\'', [assignedTo]);
    if (empRes.rows.length === 0) {
      return res.status(404).json({ error: 'Active target employee not found.' });
    }

    const inserted = await db.query(
      `INSERT INTO tasks (title, description, assigned_to, assigned_by, priority, status, progress_percent, due_date, is_demo)
       VALUES ($1, $2, $3, $4, $5, 'TODO', 0, $6, FALSE)
       RETURNING id, title, description, assigned_to, priority, status, progress_percent, due_date`,
      [title, description, assignedTo, req.user.id, priority, dueDate]
    );

    await createNotification({
      userId: empRes.rows[0].user_id,
      targetRole: 'EMPLOYEE',
      type: 'TASK',
      title: `New Task Assigned: ${title}`,
      message: `Priority: ${priority} | Due: ${dueDate}. Assigned by ${req.user.fullName}.`,
      linkSection: 'tasks'
    });

    res.status(201).json({ message: 'Task assigned successfully.', task: inserted.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/progress', requireAuth, async (req, res, next) => {
  try {
    const taskId = toInt(req.params.id);
    if (!taskId) return res.status(400).json({ error: 'Invalid task ID.' });

    const existingRes = await db.query('SELECT id, assigned_to, title FROM tasks WHERE id = $1', [taskId]);
    if (existingRes.rows.length === 0) return res.status(404).json({ error: 'Task not found.' });

    const task = existingRes.rows[0];
    if (req.user.role === 'EMPLOYEE' && task.assigned_to !== req.user.employeeId) {
      return res.status(403).json({ error: 'Access denied. You can only update tasks assigned to you.' });
    }

    const status = req.body.status ? cleanString(req.body.status, 24).toUpperCase() : undefined;
    let progress = req.body.progressPercent !== undefined ? toInt(req.body.progressPercent, NaN) : undefined;
    const note = req.body.dailyUpdateNote !== undefined ? cleanString(req.body.dailyUpdateNote, 1000) : undefined;

    if (status !== undefined && !['TODO', 'IN_PROGRESS', 'REVIEW', 'COMPLETED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid task status.' });
    }
    if (progress !== undefined && (Number.isNaN(progress) || progress < 0 || progress > 100)) {
      return res.status(400).json({ error: 'Progress must be an integer between 0 and 100.' });
    }

    if (status === 'COMPLETED' && progress === undefined) progress = 100;
    if (progress === 100 && status === undefined) {
      // Keep status coherent when progress reaches 100
      await db.query(
        `UPDATE tasks SET status = 'COMPLETED', progress_percent = 100,
         daily_update_note = COALESCE($1, daily_update_note), updated_at = NOW() WHERE id = $2`,
        [note !== undefined ? note : null, taskId]
      );
    } else {
      await db.query(
        `UPDATE tasks SET
          status = COALESCE($1, status),
          progress_percent = COALESCE($2, progress_percent),
          daily_update_note = COALESCE($3, daily_update_note),
          updated_at = NOW()
         WHERE id = $4`,
        [status || null, progress !== undefined ? progress : null, note !== undefined ? note : null, taskId]
      );
    }

    res.json({ message: 'Task progress updated.' });
  } catch (err) {
    next(err);
  }
});

router.get('/daily-updates', requireAuth, async (req, res, next) => {
  try {
    const params = [];
    let where = '';
    if (req.user.role === 'EMPLOYEE') {
      params.push(req.user.employeeId);
      where = 'WHERE d.employee_id = $1';
    }

    const result = await db.query(
      `SELECT d.id, d.employee_id, d.task_id, d.work_date, d.summary, d.blockers, d.hours_spent::float, d.is_demo, d.created_at,
              u.full_name, e.employee_code, t.title AS task_title
       FROM daily_work_updates d
       JOIN employees e ON e.id = d.employee_id
       JOIN users u ON u.id = e.user_id
       LEFT JOIN tasks t ON t.id = d.task_id
       ${where}
       ORDER BY d.work_date DESC, d.created_at DESC
       LIMIT 40`,
      params
    );

    res.json({ updates: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/daily-updates', requireAuth, async (req, res, next) => {
  try {
    if (!req.user.employeeId) {
      return res.status(400).json({ error: 'Employee profile required.' });
    }
    const summary = cleanString(req.body.summary, 1500);
    const blockers = cleanString(req.body.blockers || 'None', 500);
    const taskId = req.body.taskId ? toInt(req.body.taskId, null) : null;
    const hoursSpent = toNumber(req.body.hoursSpent, 0);

    if (summary.length < 5) {
      return res.status(400).json({ error: 'Please write at least 5 characters summarizing your work update.' });
    }
    if (hoursSpent < 0 || hoursSpent > 24) {
      return res.status(400).json({ error: 'Hours spent must be between 0 and 24.' });
    }

    const inserted = await db.query(
      `INSERT INTO daily_work_updates (employee_id, task_id, work_date, summary, blockers, hours_spent, is_demo)
       VALUES ($1, $2, CURRENT_DATE, $3, $4, $5, FALSE)
       RETURNING id, work_date, summary, blockers, hours_spent::float, created_at`,
      [req.user.employeeId, taskId, summary, blockers, hoursSpent]
    );

    res.status(201).json({ message: 'Daily work update submitted.', update: inserted.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
