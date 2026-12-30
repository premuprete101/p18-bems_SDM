const express = require('express');
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString, toInt, toNumber } = require('../middleware/validate');

const router = express.Router();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    if (!req.user.employeeId) {
      return res.status(400).json({ error: 'Employee profile not linked.' });
    }
    const result = await db.query(
      `SELECT p.id, p.pay_period, p.basic_salary::float, p.allowances::float, p.deductions::float,
              p.net_salary::float, p.payment_status, p.paid_at, p.payslip_ref, p.notes, p.is_demo, p.created_at
       FROM payroll p
       WHERE p.employee_id = $1
       ORDER BY p.pay_period DESC`,
      [req.user.employeeId]
    );
    res.json({ payrolls: result.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const period = cleanString(req.query.period || '', 32);
    const params = [];
    let where = '';
    if (period) {
      params.push(period);
      where = 'WHERE p.pay_period = $1';
    }

    const result = await db.query(
      `SELECT p.id, p.employee_id, p.pay_period, p.basic_salary::float, p.allowances::float, p.deductions::float,
              p.net_salary::float, p.payment_status, p.paid_at, p.payslip_ref, p.notes, p.is_demo,
              e.employee_code, u.full_name, d.name AS department_name
       FROM payroll p
       JOIN employees e ON e.id = p.employee_id
       JOIN users u ON u.id = e.user_id
       LEFT JOIN departments d ON d.id = e.department_id
       ${where}
       ORDER BY p.pay_period DESC, e.employee_code ASC`,
      params
    );

    res.json({ payrolls: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const employeeId = toInt(req.body.employeeId);
    const payPeriod = cleanString(req.body.payPeriod, 32);
    const basicSalary = toNumber(req.body.basicSalary, NaN);
    const allowances = toNumber(req.body.allowances ?? 0, NaN);
    const deductions = toNumber(req.body.deductions ?? 0, NaN);
    const notes = cleanString(req.body.notes || '', 500);

    if (!employeeId) return res.status(400).json({ error: 'Employee is required.' });
    if (!/^\d{4}-\d{2}$/.test(payPeriod)) return res.status(400).json({ error: 'Pay period must be YYYY-MM.' });
    if ([basicSalary, allowances, deductions].some((v) => Number.isNaN(v) || v < 0)) {
      return res.status(400).json({ error: 'Salary values must be non-negative numbers.' });
    }

    const empRes = await db.query('SELECT employee_code FROM employees WHERE id = $1', [employeeId]);
    if (empRes.rows.length === 0) return res.status(404).json({ error: 'Employee not found.' });

    const netSalary = Math.max(0, Math.round((basicSalary + allowances - deductions) * 100) / 100);
    const payslipRef = `P18-PAY-${payPeriod}-${empRes.rows[0].employee_code}`;

    const inserted = await db.query(
      `INSERT INTO payroll (employee_id, pay_period, basic_salary, allowances, deductions, net_salary, payment_status, payslip_ref, notes, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8, FALSE)
       ON CONFLICT (employee_id, pay_period)
       DO UPDATE SET basic_salary = EXCLUDED.basic_salary, allowances = EXCLUDED.allowances,
                     deductions = EXCLUDED.deductions, net_salary = EXCLUDED.net_salary, notes = EXCLUDED.notes
       RETURNING id, employee_id, pay_period, basic_salary::float, allowances::float, deductions::float, net_salary::float, payment_status, payslip_ref`,
      [employeeId, payPeriod, basicSalary, allowances, deductions, netSalary, payslipRef, notes]
    );

    res.status(201).json({ message: 'Payroll record saved.', payroll: inserted.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', requireAuth, requireRole('ADMIN', 'HR_MANAGER'), async (req, res, next) => {
  try {
    const payrollId = toInt(req.params.id);
    if (!payrollId) return res.status(400).json({ error: 'Invalid payroll ID.' });

    const status = cleanString(req.body.paymentStatus, 24).toUpperCase();
    if (!['PENDING', 'PAID'].includes(status)) {
      return res.status(400).json({ error: 'Payment status must be PENDING or PAID.' });
    }

    const updated = await db.query(
      `UPDATE payroll
       SET payment_status = $1, paid_at = CASE WHEN $1 = 'PAID' THEN NOW() ELSE NULL END
       WHERE id = $2
       RETURNING id, payment_status, paid_at`,
      [status, payrollId]
    );

    if (updated.rows.length === 0) return res.status(404).json({ error: 'Payroll record not found.' });
    res.json({ message: `Payroll marked as ${status}.`, payroll: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/payslip', requireAuth, async (req, res, next) => {
  try {
    const payrollId = toInt(req.params.id);
    if (!payrollId) return res.status(400).json({ error: 'Invalid payroll ID.' });

    const result = await db.query(
      `SELECT p.*, e.employee_code, e.job_title, u.full_name, u.email, d.name AS department_name
       FROM payroll p
       JOIN employees e ON e.id = p.employee_id
       JOIN users u ON u.id = e.user_id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE p.id = $1`,
      [payrollId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Payslip not found.' });
    }

    const slip = result.rows[0];
    if (req.user.role === 'EMPLOYEE' && slip.employee_id !== req.user.employeeId) {
      return res.status(403).json({ error: 'Access denied. You can only download your own payslips.' });
    }

    if (req.query.format === 'html') {
      const demoTag = slip.is_demo ? '<span style="background:#FEF3C7;color:#92400E;padding:3px 8px;border-radius:999px;font-size:12px;font-weight:700;">DEMO SAMPLE RECORD</span>' : '';
      const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="robots" content="noindex, nofollow" />
<title>P18 Payslip - ${escapeHtml(slip.payslip_ref)}</title>
<style>
  body { font-family: Arial, sans-serif; margin: 40px; color: #1E293B; }
  .box { max-width: 720px; margin: auto; border: 1px solid #CBD5E1; border-radius: 12px; padding: 32px; }
  .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0F2942; padding-bottom: 16px; margin-bottom: 24px; }
  .brand { font-size: 24px; font-weight: 800; color: #0F2942; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; }
  th, td { padding: 10px 12px; border-bottom: 1px solid #E2E8F0; text-align: left; }
  th { background: #F8FAFC; color: #0F2942; }
  .total { font-size: 18px; font-weight: 700; color: #0D9488; }
</style>
</head>
<body>
  <div class="box">
    <div class="hdr">
      <div>
        <div class="brand">P18 — Payslip Statement</div>
        <div style="color:#64748B;font-size:13px;">Manage Smarter. Grow Together.</div>
      </div>
      <div>${demoTag}</div>
    </div>
    <p><strong>Reference:</strong> ${escapeHtml(slip.payslip_ref)} &nbsp;|&nbsp; <strong>Pay Period:</strong> ${escapeHtml(slip.pay_period)}</p>
    <p><strong>Employee:</strong> ${escapeHtml(slip.full_name)} (${escapeHtml(slip.employee_code)})</p>
    <p><strong>Role / Department:</strong> ${escapeHtml(slip.job_title)} — ${escapeHtml(slip.department_name || 'N/A')}</p>
    <p><strong>Status:</strong> ${escapeHtml(slip.payment_status)}</p>
    <table>
      <thead><tr><th>Component</th><th>Amount (USD Sample Units)</th></tr></thead>
      <tbody>
        <tr><td>Basic Salary</td><td>$${Number(slip.basic_salary).toFixed(2)}</td></tr>
        <tr><td>Allowances</td><td>+$${Number(slip.allowances).toFixed(2)}</td></tr>
        <tr><td>Deductions</td><td>-$${Number(slip.deductions).toFixed(2)}</td></tr>
        <tr><td class="total">Net Pay</td><td class="total">$${Number(slip.net_salary).toFixed(2)}</td></tr>
      </tbody>
    </table>
    <p style="margin-top:24px;font-size:12px;color:#64748B;">Note: ${escapeHtml(slip.notes || 'Generated via P18 Business & Employee Management System')}</p>
  </div>
</body>
</html>`;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${slip.payslip_ref}.html"`);
      return res.send(html);
    }

    res.json({ payslip: slip });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
