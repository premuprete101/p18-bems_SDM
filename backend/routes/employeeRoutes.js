const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString, isValidEmail, isValidDateString, toNumber, toInt } = require('../middleware/validate');

const router = express.Router();

router.get('/departments', requireAuth, async (_req, res, next) => {
  try {
    const result = await db.query('SELECT id, name, code, description FROM departments ORDER BY name ASC');
    res.json({ departments: result.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT e.id, e.employee_code, e.job_title, e.employment_type, e.phone, e.location,
              e.join_date, e.base_salary::float, e.status, e.is_demo,
              u.id AS user_id, u.email, u.full_name, u.role, u.is_active, u.last_login_at,
              d.id AS department_id, d.name AS department_name, d.code AS department_code
       FROM employees e
       JOIN users u ON u.id = e.user_id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE u.id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Employee profile not found.' });
    }
    res.json({ employee: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const search = cleanString(req.query.search || '', 100).toLowerCase();
    const status = cleanString(req.query.status || '', 24).toUpperCase();
    const departmentId = toInt(req.query.departmentId, 0);

    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(LOWER(u.full_name) LIKE $${params.length} OR LOWER(u.email) LIKE $${params.length} OR LOWER(e.employee_code) LIKE $${params.length} OR LOWER(e.job_title) LIKE $${params.length})`);
    }
    if (status && ['ACTIVE', 'ON_LEAVE', 'INACTIVE'].includes(status)) {
      params.push(status);
      conditions.push(`e.status = $${params.length}`);
    }
    if (departmentId > 0) {
      params.push(departmentId);
      conditions.push(`e.department_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await db.query(
      `SELECT e.id, e.employee_code, e.job_title, e.employment_type, e.phone, e.location,
              e.join_date, e.base_salary::float, e.status, e.is_demo,
              u.id AS user_id, u.email, u.full_name, u.role, u.is_active,
              d.id AS department_id, d.name AS department_name
       FROM employees e
       JOIN users u ON u.id = e.user_id
       LEFT JOIN departments d ON d.id = e.department_id
       ${whereClause}
       ORDER BY e.id ASC`,
      params
    );

    res.json({ employees: result.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const targetId = toInt(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'Invalid employee ID.' });
    }

    if (req.user.role === 'EMPLOYEE' && req.user.employeeId !== targetId) {
      return res.status(403).json({ error: 'Access denied. You can only view your own employee record.' });
    }

    const result = await db.query(
      `SELECT e.id, e.employee_code, e.job_title, e.employment_type, e.phone, e.location,
              e.join_date, e.base_salary::float, e.status, e.is_demo,
              u.id AS user_id, u.email, u.full_name, u.role, u.is_active, u.last_login_at,
              d.id AS department_id, d.name AS department_name
       FROM employees e
       JOIN users u ON u.id = e.user_id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.id = $1`,
      [targetId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Employee record not found.' });
    }
    res.json({ employee: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const fullName = cleanString(req.body.fullName, 150);
    const email = cleanString(req.body.email, 255).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const role = cleanString(req.body.role || 'EMPLOYEE', 32).toUpperCase();
    const departmentId = toInt(req.body.departmentId, null);
    const jobTitle = cleanString(req.body.jobTitle, 120);
    const employmentType = cleanString(req.body.employmentType || 'FULL_TIME', 40).toUpperCase();
    const phone = cleanString(req.body.phone || '', 40);
    const location = cleanString(req.body.location || '', 120);
    const joinDate = req.body.joinDate ? cleanString(req.body.joinDate, 16) : new Date().toISOString().slice(0, 10);
    const baseSalary = toNumber(req.body.baseSalary, 0);

    if (fullName.length < 2) return res.status(400).json({ error: 'Full name is required.' });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Valid email is required.' });
    if (password.length < 8) return res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
    if (!['ADMIN', 'HR_MANAGER', 'EMPLOYEE'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role selected.' });
    }
    if (req.user.role === 'HR_MANAGER' && role === 'ADMIN') {
      return res.status(403).json({ error: 'HR Managers cannot create Administrator accounts.' });
    }
    if (!jobTitle) return res.status(400).json({ error: 'Job title is required.' });
    if (!['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'].includes(employmentType)) {
      return res.status(400).json({ error: 'Invalid employment type.' });
    }
    if (!isValidDateString(joinDate)) return res.status(400).json({ error: 'Join date must be YYYY-MM-DD.' });
    if (Number.isNaN(baseSalary) || baseSalary < 0) {
      return res.status(400).json({ error: 'Base salary must be a non-negative number.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const created = await db.withTransaction(async (tx) => {
      const userRes = await tx.query(
        'INSERT INTO users (email, password_hash, role, full_name, is_active) VALUES ($1, $2, $3, $4, TRUE) RETURNING id',
        [email, passwordHash, role, fullName]
      );
      const userId = userRes.rows[0].id;
      const code = cleanString(req.body.employeeCode || '', 32) || `P18-${String(userId + 100).padStart(3, '0')}`;

      const empRes = await tx.query(
        `INSERT INTO employees (user_id, department_id, employee_code, job_title, employment_type, phone, location, join_date, base_salary, status, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ACTIVE', FALSE)
         RETURNING id, employee_code, job_title, employment_type, phone, location, join_date, base_salary::float, status`,
        [userId, departmentId, code, jobTitle, employmentType, phone, location, joinDate, baseSalary]
      );

      return {
        ...empRes.rows[0],
        user_id: userId,
        email,
        full_name: fullName,
        role,
        is_active: true
      };
    });

    res.status(201).json({ employee: created, message: 'Employee added successfully.' });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const empId = toInt(req.params.id);
    if (!empId) return res.status(400).json({ error: 'Invalid employee ID.' });

    const existingRes = await db.query(
      'SELECT e.id, e.user_id, u.role FROM employees e JOIN users u ON u.id = e.user_id WHERE e.id = $1',
      [empId]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Employee not found.' });
    }
    const existing = existingRes.rows[0];

    if (req.user.role === 'HR_MANAGER' && existing.role === 'ADMIN') {
      return res.status(403).json({ error: 'HR Managers cannot modify Administrator accounts.' });
    }

    const fullName = cleanString(req.body.fullName, 150);
    const jobTitle = cleanString(req.body.jobTitle, 120);
    const departmentId = req.body.departmentId === null || req.body.departmentId === '' ? null : toInt(req.body.departmentId, undefined);
    const employmentType = req.body.employmentType ? cleanString(req.body.employmentType, 40).toUpperCase() : undefined;
    const phone = req.body.phone !== undefined ? cleanString(req.body.phone, 40) : undefined;
    const location = req.body.location !== undefined ? cleanString(req.body.location, 120) : undefined;
    const baseSalary = req.body.baseSalary !== undefined ? toNumber(req.body.baseSalary, NaN) : undefined;
    const role = req.body.role ? cleanString(req.body.role, 32).toUpperCase() : undefined;

    if (role !== undefined) {
      if (!['ADMIN', 'HR_MANAGER', 'EMPLOYEE'].includes(role)) {
        return res.status(400).json({ error: 'Invalid role.' });
      }
      if (req.user.role !== 'ADMIN' && role !== existing.role) {
        return res.status(403).json({ error: 'Only Administrators can change user roles.' });
      }
    }
    if (baseSalary !== undefined && (Number.isNaN(baseSalary) || baseSalary < 0)) {
      return res.status(400).json({ error: 'Base salary must be non-negative.' });
    }
    if (employmentType !== undefined && !['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'].includes(employmentType)) {
      return res.status(400).json({ error: 'Invalid employment type.' });
    }

    await db.withTransaction(async (tx) => {
      if (fullName || role) {
        await tx.query(
          `UPDATE users SET
            full_name = COALESCE(NULLIF($1, ''), full_name),
            role = COALESCE($2, role),
            updated_at = NOW()
           WHERE id = $3`,
          [fullName, role || null, existing.user_id]
        );
      }

      await tx.query(
        `UPDATE employees SET
          job_title = COALESCE(NULLIF($1, ''), job_title),
          department_id = CASE WHEN $2::boolean THEN $3 ELSE department_id END,
          employment_type = COALESCE($4, employment_type),
          phone = COALESCE($5, phone),
          location = COALESCE($6, location),
          base_salary = COALESCE($7, base_salary),
          updated_at = NOW()
         WHERE id = $8`,
        [
          jobTitle,
          departmentId !== undefined,
          departmentId ?? null,
          employmentType || null,
          phone !== undefined ? phone : null,
          location !== undefined ? location : null,
          baseSalary !== undefined ? baseSalary : null,
          empId
        ]
      );
    });

    res.json({ message: 'Employee record updated successfully.' });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const empId = toInt(req.params.id);
    if (!empId) return res.status(400).json({ error: 'Invalid employee ID.' });

    const nextStatus = cleanString(req.body.status, 24).toUpperCase();
    if (!['ACTIVE', 'ON_LEAVE', 'INACTIVE'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Status must be ACTIVE, ON_LEAVE, or INACTIVE.' });
    }

    const empRes = await db.query(
      'SELECT e.id, e.user_id, u.role FROM employees e JOIN users u ON u.id = e.user_id WHERE e.id = $1',
      [empId]
    );
    if (empRes.rows.length === 0) return res.status(404).json({ error: 'Employee not found.' });

    const target = empRes.rows[0];
    if (target.user_id === req.user.id && nextStatus === 'INACTIVE') {
      return res.status(400).json({ error: 'You cannot deactivate your own active account.' });
    }
    if (req.user.role === 'HR_MANAGER' && target.role === 'ADMIN') {
      return res.status(403).json({ error: 'HR Managers cannot change Administrator account status.' });
    }

    const isActive = nextStatus !== 'INACTIVE';

    await db.withTransaction(async (tx) => {
      await tx.query('UPDATE employees SET status = $1, updated_at = NOW() WHERE id = $2', [nextStatus, empId]);
      await tx.query('UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2', [isActive, target.user_id]);
    });

    res.json({ message: `Employee status updated to ${nextStatus}.`, status: nextStatus, isActive });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
