const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/overview', requireAuth, async (req, res, next) => {
  try {
    const { role, employeeId } = req.user;

    if (role === 'ADMIN') {
      const [empRes, finRes, taskRes, attRes, leaveRes, monthlyRes, invRes, inqRes] = await Promise.all([
        db.query(`
          SELECT
            COUNT(*)::int AS total_employees,
            COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_employees
          FROM employees
        `),
        db.query(`
          SELECT
            COALESCE(SUM(amount) FILTER (WHERE tx_type = 'INCOME'), 0)::float AS total_revenue,
            COALESCE(SUM(amount) FILTER (WHERE tx_type = 'EXPENSE'), 0)::float AS total_expenses
          FROM transactions
        `),
        db.query(`
          SELECT
            COUNT(*)::int AS total_tasks,
            COUNT(*) FILTER (WHERE status != 'COMPLETED')::int AS pending_tasks,
            COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_tasks
          FROM tasks
        `),
        db.query(`
          SELECT
            COUNT(*) FILTER (WHERE status IN ('PRESENT', 'REMOTE', 'LATE'))::int AS present_today,
            COUNT(*) FILTER (WHERE status = 'ABSENT')::int AS absent_today,
            COUNT(*)::int AS logged_today
          FROM attendance
          WHERE work_date = CURRENT_DATE
        `),
        db.query(`SELECT COUNT(*)::int AS pending_leaves FROM leave_requests WHERE status = 'PENDING'`),
        db.query(`
          SELECT
            TO_CHAR(tx_date, 'YYYY-MM') AS month,
            COALESCE(SUM(amount) FILTER (WHERE tx_type = 'INCOME'), 0)::float AS revenue,
            COALESCE(SUM(amount) FILTER (WHERE tx_type = 'EXPENSE'), 0)::float AS expenses
          FROM transactions
          GROUP BY TO_CHAR(tx_date, 'YYYY-MM')
          ORDER BY month ASC
        `),
        db.query(`SELECT COUNT(*)::int AS low_stock_count FROM products WHERE stock_qty <= reorder_level AND status != 'DISCONTINUED'`),
        db.query(`SELECT id, full_name, email, subject, created_at FROM contact_inquiries ORDER BY created_at DESC LIMIT 5`)
      ]);

      const fin = finRes.rows[0];
      const netProfit = Math.round((fin.total_revenue - fin.total_expenses) * 100) / 100;

      return res.json({
        role,
        isDemoEnvironment: true,
        metrics: {
          totalEmployees: empRes.rows[0].total_employees,
          activeEmployees: empRes.rows[0].active_employees,
          totalRevenue: fin.total_revenue,
          totalExpenses: fin.total_expenses,
          netProfit,
          pendingTasks: taskRes.rows[0].pending_tasks,
          completedTasks: taskRes.rows[0].completed_tasks,
          totalTasks: taskRes.rows[0].total_tasks,
          presentToday: attRes.rows[0].present_today,
          absentToday: attRes.rows[0].absent_today,
          pendingLeaves: leaveRes.rows[0].pending_leaves,
          lowStockCount: invRes.rows[0].low_stock_count
        },
        charts: {
          monthlyFinancials: monthlyRes.rows,
          taskDistribution: [
            { label: 'Pending / Active', count: taskRes.rows[0].pending_tasks },
            { label: 'Completed', count: taskRes.rows[0].completed_tasks }
          ]
        },
        recentInquiries: inqRes.rows
      });
    }

    if (role === 'HR_MANAGER') {
      const [empRes, attRes, leaveRes, taskRes, deptRes] = await Promise.all([
        db.query(`
          SELECT
            COUNT(*)::int AS total_employees,
            COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_employees,
            COUNT(*) FILTER (WHERE status = 'ON_LEAVE')::int AS on_leave_employees
          FROM employees
        `),
        db.query(`
          SELECT
            COUNT(*) FILTER (WHERE status IN ('PRESENT', 'REMOTE', 'LATE'))::int AS present_today,
            COUNT(*) FILTER (WHERE status = 'ABSENT')::int AS absent_today,
            COUNT(*)::int AS logged_today
          FROM attendance
          WHERE work_date = CURRENT_DATE
        `),
        db.query(`
          SELECT
            COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_leaves,
            COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved_leaves,
            COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected_leaves
          FROM leave_requests
        `),
        db.query(`
          SELECT
            COUNT(*) FILTER (WHERE status != 'COMPLETED')::int AS pending_tasks,
            COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_tasks
          FROM tasks
        `),
        db.query(`
          SELECT d.name AS department, COUNT(e.id)::int AS count
          FROM departments d
          LEFT JOIN employees e ON e.department_id = d.id AND e.status = 'ACTIVE'
          GROUP BY d.name
          ORDER BY count DESC
        `)
      ]);

      return res.json({
        role,
        isDemoEnvironment: true,
        metrics: {
          totalEmployees: empRes.rows[0].total_employees,
          activeEmployees: empRes.rows[0].active_employees,
          onLeaveEmployees: empRes.rows[0].on_leave_employees,
          presentToday: attRes.rows[0].present_today,
          absentToday: attRes.rows[0].absent_today,
          pendingLeaves: leaveRes.rows[0].pending_leaves,
          approvedLeaves: leaveRes.rows[0].approved_leaves,
          pendingTasks: taskRes.rows[0].pending_tasks,
          completedTasks: taskRes.rows[0].completed_tasks
        },
        charts: {
          departmentHeadcount: deptRes.rows,
          leaveBreakdown: leaveRes.rows[0]
        }
      });
    }

    // EMPLOYEE
    const [attTodayRes, hoursMonthRes, taskRes, leaveRes, payRes, meetRes, annRes] = await Promise.all([
      db.query('SELECT status, check_in, check_out, hours_worked FROM attendance WHERE employee_id = $1 AND work_date = CURRENT_DATE', [employeeId]),
      db.query(`
        SELECT COALESCE(SUM(hours_worked), 0)::float AS total_hours, COUNT(*)::int AS days_logged
        FROM attendance
        WHERE employee_id = $1 AND work_date >= DATE_TRUNC('month', CURRENT_DATE)
      `, [employeeId]),
      db.query(`
        SELECT
          COUNT(*)::int AS total_tasks,
          COUNT(*) FILTER (WHERE status != 'COMPLETED')::int AS open_tasks,
          COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_tasks
        FROM tasks WHERE assigned_to = $1
      `, [employeeId]),
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_leaves,
          COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved_leaves
        FROM leave_requests WHERE employee_id = $1
      `, [employeeId]),
      db.query(`
        SELECT pay_period, net_salary::float, payment_status
        FROM payroll WHERE employee_id = $1
        ORDER BY pay_period DESC LIMIT 1
      `, [employeeId]),
      db.query(`SELECT COUNT(*)::int AS upcoming_meetings FROM meetings WHERE meeting_date >= CURRENT_DATE AND audience IN ('ALL', 'EMPLOYEE')`),
      db.query(`SELECT COUNT(*)::int AS announcements_count FROM announcements WHERE audience IN ('ALL', 'EMPLOYEE')`)
    ]);

    res.json({
      role,
      isDemoEnvironment: true,
      metrics: {
        todayAttendance: attTodayRes.rows[0] || null,
        monthHoursWorked: hoursMonthRes.rows[0].total_hours,
        monthDaysLogged: hoursMonthRes.rows[0].days_logged,
        totalTasks: taskRes.rows[0].total_tasks,
        openTasks: taskRes.rows[0].open_tasks,
        completedTasks: taskRes.rows[0].completed_tasks,
        pendingLeaves: leaveRes.rows[0].pending_leaves,
        approvedLeaves: leaveRes.rows[0].approved_leaves,
        latestPayroll: payRes.rows[0] || null,
        upcomingMeetings: meetRes.rows[0].upcoming_meetings,
        announcementsCount: annRes.rows[0].announcements_count
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
