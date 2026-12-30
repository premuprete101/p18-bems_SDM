const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString, isValidDateString, toInt, toNumber } = require('../middleware/validate');

const router = express.Router();

function currentTimeHHMM() {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function calcHoursBetween(startHHMM, endHHMM) {
  if (!startHHMM || !endHHMM) return 0;
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0;
  const diffMin = Math.max(0, (eh * 60 + em) - (sh * 60 + sm));
  return Math.round((diffMin / 60) * 100) / 100;
}

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    if (!req.user.employeeId) {
      return res.status(400).json({ error: 'No employee profile linked to this account.' });
    }

    const records = await db.query(
      `SELECT id, work_date, check_in, check_out, hours_worked::float, status, notes, is_demo
       FROM attendance
       WHERE employee_id = $1
       ORDER BY work_date DESC
       LIMIT 31`,
      [req.user.employeeId]
    );

    const summary = await db.query(
      `SELECT
        COUNT(*) FILTER (WHERE status IN ('PRESENT', 'REMOTE', 'LATE'))::int AS days_present,
        COUNT(*) FILTER (WHERE status = 'ABSENT')::int AS days_absent,
        COALESCE(SUM(hours_worked), 0)::float AS total_hours
       FROM attendance
       WHERE employee_id = $1 AND work_date >= DATE_TRUNC('month', CURRENT_DATE)`,
      [req.user.employeeId]
    );

    res.json({
      records: records.rows,
      monthlySummary: summary.rows[0]
    });
  } catch (err) {
    next(err);
  }
});

router.post('/check-in', requireAuth, async (req, res, next) => {
  try {
    if (!req.user.employeeId) {
      return res.status(400).json({ error: 'No employee profile linked to this account.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    const existing = await db.query(
      'SELECT id, check_in FROM attendance WHERE employee_id = $1 AND work_date = $2',
      [req.user.employeeId, today]
    );
    if (existing.rows.length > 0 && existing.rows[0].check_in) {
      return res.status(409).json({ error: `Already checked in today at ${existing.rows[0].check_in}.` });
    }

    const mode = cleanString(req.body.mode || 'PRESENT', 24).toUpperCase();
    const checkIn = currentTimeHHMM();
    const hourNum = Number(checkIn.split(':')[0]);
    const status = mode === 'REMOTE' ? 'REMOTE' : (hourNum >= 10 ? 'LATE' : 'PRESENT');

    const resInsert = await db.query(
      `INSERT INTO attendance (employee_id, work_date, check_in, check_out, hours_worked, status, notes, is_demo)
       VALUES ($1, $2, $3, '', 0, $4, $5, FALSE)
       ON CONFLICT (employee_id, work_date)
       DO UPDATE SET check_in = EXCLUDED.check_in, status = EXCLUDED.status
       RETURNING id, work_date, check_in, status`,
      [req.user.employeeId, today, checkIn, status, cleanString(req.body.notes || '', 250)]
    );

    res.status(201).json({
      message: `Checked in at ${checkIn} (${status}).`,
      record: resInsert.rows[0]
    });
  } catch (err) {
    next(err);
  }
});

router.post('/check-out', requireAuth, async (req, res, next) => {
  try {
    if (!req.user.employeeId) {
      return res.status(400).json({ error: 'No employee profile linked to this account.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    const existing = await db.query(
      'SELECT id, check_in, check_out FROM attendance WHERE employee_id = $1 AND work_date = $2',
      [req.user.employeeId, today]
    );
    if (existing.rows.length === 0 || !existing.rows[0].check_in) {
      return res.status(400).json({ error: 'Please check in first before checking out.' });
    }
    if (existing.rows[0].check_out) {
      return res.status(409).json({ error: `Already checked out today at ${existing.rows[0].check_out}.` });
    }

    const checkOut = currentTimeHHMM();
    const hoursWorked = calcHoursBetween(existing.rows[0].check_in, checkOut);

    const updated = await db.query(
      `UPDATE attendance SET check_out = $1, hours_worked = $2
       WHERE id = $3
       RETURNING id, work_date, check_in, check_out, hours_worked::float, status`,
      [checkOut, hoursWorked, existing.rows[0].id]
    );

    res.json({
      message: `Checked out at ${checkOut} (${hoursWorked} hrs logged).`,
      record: updated.rows[0]
    });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const dateFilter = cleanString(req.query.date || '', 16);
    const statusFilter = cleanString(req.query.status || '', 24).toUpperCase();
    const employeeId = toInt(req.query.employeeId, 0);

    const conds = [];
    const params = [];

    if (dateFilter && isValidDateString(dateFilter)) {
      params.push(dateFilter);
      conds.push(`a.work_date = $${params.length}`);
    }
    if (statusFilter && ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'REMOTE'].includes(statusFilter)) {
      params.push(statusFilter);
      conds.push(`a.status = $${params.length}`);
    }
    if (employeeId > 0) {
      params.push(employeeId);
      conds.push(`a.employee_id = $${params.length}`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const [recordsRes, reportRes] = await Promise.all([
      db.query(
        `SELECT a.id, a.employee_id, a.work_date, a.check_in, a.check_out, a.hours_worked::float, a.status, a.notes, a.is_demo,
                e.employee_code, u.full_name, d.name AS department_name
         FROM attendance a
         JOIN employees e ON e.id = a.employee_id
         JOIN users u ON u.id = e.user_id
         LEFT JOIN departments d ON d.id = e.department_id
         ${where}
         ORDER BY a.work_date DESC, e.employee_code ASC
         LIMIT 120`,
        params
      ),
      db.query(`
        SELECT
          e.id AS employee_id, e.employee_code, u.full_name,
          COUNT(a.id) FILTER (WHERE a.status IN ('PRESENT', 'REMOTE', 'LATE'))::int AS present_days,
          COUNT(a.id) FILTER (WHERE a.status = 'ABSENT')::int AS absent_days,
          COALESCE(SUM(a.hours_worked), 0)::float AS total_hours
        FROM employees e
        JOIN users u ON u.id = e.user_id
        LEFT JOIN attendance a ON a.employee_id = e.id AND a.work_date >= CURRENT_DATE - INTERVAL '30 days'
        WHERE e.status = 'ACTIVE'
        GROUP BY e.id, e.employee_code, u.full_name
        ORDER BY e.employee_code ASC
      `)
    ]);

    res.json({
      records: recordsRes.rows,
      report30Days: reportRes.rows
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const employeeId = toInt(req.body.employeeId);
    const workDate = cleanString(req.body.workDate, 16);
    const status = cleanString(req.body.status, 24).toUpperCase();
    const checkIn = cleanString(req.body.checkIn || '', 16);
    const checkOut = cleanString(req.body.checkOut || '', 16);
    const notes = cleanString(req.body.notes || '', 300);

    let hoursWorked = toNumber(req.body.hoursWorked, NaN);
    if (Number.isNaN(hoursWorked)) {
      hoursWorked = status === 'ABSENT' ? 0 : calcHoursBetween(checkIn, checkOut);
    }

    if (!employeeId) return res.status(400).json({ error: 'Employee is required.' });
    if (!isValidDateString(workDate)) return res.status(400).json({ error: 'Valid workDate (YYYY-MM-DD) is required.' });
    if (!['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'REMOTE'].includes(status)) {
      return res.status(400).json({ error: 'Invalid attendance status.' });
    }
    if (hoursWorked < 0 || hoursWorked > 24) {
      return res.status(400).json({ error: 'Hours worked must be between 0 and 24.' });
    }

    const resRow = await db.query(
      `INSERT INTO attendance (employee_id, work_date, check_in, check_out, hours_worked, status, notes, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)
       ON CONFLICT (employee_id, work_date)
       DO UPDATE SET check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out,
                     hours_worked = EXCLUDED.hours_worked, status = EXCLUDED.status, notes = EXCLUDED.notes
       RETURNING id, employee_id, work_date, check_in, check_out, hours_worked::float, status`,
      [employeeId, workDate, checkIn, checkOut, hoursWorked, status, notes]
    );

    res.status(201).json({ message: 'Attendance record saved.', record: resRow.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
