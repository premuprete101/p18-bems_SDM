const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { runMigrations } = require('../migrations/runner');

function offsetDaysIso(offsetDays) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function monthDateIso(monthsAgo, dayOfMonth = 15) {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - monthsAgo);
  d.setUTCDate(dayOfMonth);
  return d.toISOString().slice(0, 10);
}

function periodLabel(monthsAgo) {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - monthsAgo);
  return d.toISOString().slice(0, 7);
}

async function seedDemoData({ force = false } = {}) {
  await runMigrations();

  const existing = await db.query('SELECT COUNT(*)::int AS count FROM users');
  if (existing.rows[0].count > 0 && !force) {
    return { seeded: false, reason: 'Database already contains user records.' };
  }

  const adminPass = await bcrypt.hash('P18Admin!2026', 10);
  const hrPass = await bcrypt.hash('P18Hr!2026', 10);
  const empPass = await bcrypt.hash('P18Emp!2026', 10);

  await db.withTransaction(async (tx) => {
    if (force) {
      await tx.query(`
        TRUNCATE TABLE
          revoked_tokens, contact_inquiries, daily_work_updates, notifications,
          documents, meetings, announcements, transactions, products, customers,
          payroll, tasks, leave_requests, attendance, employees, users, departments
        RESTART IDENTITY CASCADE
      `);
    }

    // 1. Departments
    const deptRows = [
      ['Engineering & Platform', 'ENG', 'Demo product engineering and cloud operations unit'],
      ['People & Operations', 'HR', 'Demo human resources, talent, and workplace operations'],
      ['Business & Finance', 'FIN', 'Demo commercial operations, inventory, and financial planning'],
      ['Design & Brand', 'DES', 'Demo UI/UX, brand identity, and visual systems']
    ];
    const depts = {};
    for (const [name, code, description] of deptRows) {
      const res = await tx.query(
        'INSERT INTO departments (name, code, description) VALUES ($1, $2, $3) RETURNING id, code',
        [name, code, description]
      );
      depts[code] = res.rows[0].id;
    }

    // 2. Users (3 required roles + additional demo team members)
    const userDefs = [
      { email: 'admin@p18-demo.local', hash: adminPass, role: 'ADMIN', fullName: 'Aarav Mehta (Demo Admin)', dept: 'FIN', code: 'P18-001', title: 'Managing Director [DEMO]', salary: 9500, joinOffset: -420 },
      { email: 'hr@p18-demo.local', hash: hrPass, role: 'HR_MANAGER', fullName: 'Maya Kapoor (Demo HR Manager)', dept: 'HR', code: 'P18-002', title: 'HR Operations Lead [DEMO]', salary: 6800, joinOffset: -360 },
      { email: 'employee@p18-demo.local', hash: empPass, role: 'EMPLOYEE', fullName: 'Rohan Sharma (Demo Employee)', dept: 'ENG', code: 'P18-003', title: 'Full-Stack Developer [DEMO]', salary: 5400, joinOffset: -280 },
      { email: 'alex.rivera@p18-demo.local', hash: empPass, role: 'EMPLOYEE', fullName: 'Alex Rivera (Demo Analyst)', dept: 'FIN', code: 'P18-004', title: 'Operations Analyst [DEMO]', salary: 4900, joinOffset: -210 },
      { email: 'priya.nair@p18-demo.local', hash: empPass, role: 'EMPLOYEE', fullName: 'Priya Nair (Demo Designer)', dept: 'DES', code: 'P18-005', title: 'Product Designer [DEMO]', salary: 5200, joinOffset: -150 }
    ];

    const usersByEmail = {};
    const empsByCode = {};

    for (let i = 0; i < userDefs.length; i++) {
      const u = userDefs[i];
      const uRes = await tx.query(
        'INSERT INTO users (email, password_hash, role, full_name, is_active) VALUES ($1, $2, $3, $4, TRUE) RETURNING id, email, role, full_name',
        [u.email, u.hash, u.role, u.fullName]
      );
      const userId = uRes.rows[0].id;
      usersByEmail[u.email] = userId;

      const eRes = await tx.query(
        `INSERT INTO employees (user_id, department_id, employee_code, job_title, employment_type, phone, location, join_date, base_salary, status, is_demo)
         VALUES ($1, $2, $3, $4, 'FULL_TIME', $5, $6, $7, $8, 'ACTIVE', TRUE)
         RETURNING id, employee_code`,
        [
          userId,
          depts[u.dept],
          u.code,
          u.title,
          `+1-555-010${i + 1} [DEMO]`,
          i % 2 === 0 ? 'Remote Workspace [DEMO]' : 'HQ Hub [DEMO]',
          offsetDaysIso(u.joinOffset),
          u.salary
        ]
      );
      empsByCode[u.code] = eRes.rows[0].id;
    }

    const adminUserId = usersByEmail['admin@p18-demo.local'];
    const hrUserId = usersByEmail['hr@p18-demo.local'];
    const emp1UserId = usersByEmail['employee@p18-demo.local'];

    const empCodes = ['P18-001', 'P18-002', 'P18-003', 'P18-004', 'P18-005'];

    // 3. Attendance (last 6 working days for all demo employees)
    for (let dayOffset = -5; dayOffset <= 0; dayOffset++) {
      const dateIso = offsetDaysIso(dayOffset);
      for (let idx = 0; idx < empCodes.length; idx++) {
        const empId = empsByCode[empCodes[idx]];
        // Keep today unchecked for P18-003 (default demo employee) so they can test Check-In live!
        if (dayOffset === 0 && empCodes[idx] === 'P18-003') continue;

        let status = 'PRESENT';
        let checkIn = '09:05';
        let checkOut = dayOffset === 0 ? '' : '17:35';
        let hours = dayOffset === 0 ? 4.5 : 8.5;

        if (dayOffset === -2 && idx === 3) {
          status = 'LATE';
          checkIn = '10:15';
          hours = 7.25;
        } else if (dayOffset === -1 && idx === 4) {
          status = 'REMOTE';
          checkIn = '09:00';
          hours = 8.0;
        } else if (dayOffset === -3 && idx === 3) {
          status = 'ABSENT';
          checkIn = '';
          checkOut = '';
          hours = 0;
        }

        await tx.query(
          `INSERT INTO attendance (employee_id, work_date, check_in, check_out, hours_worked, status, notes, is_demo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
          [empId, dateIso, checkIn, checkOut, hours, status, '[DEMO] Sample attendance entry']
        );
      }
    }

    // 4. Leave Requests
    const leaves = [
      [empsByCode['P18-003'], 'ANNUAL', offsetDaysIso(7), offsetDaysIso(9), 3, '[DEMO] Scheduled family travel', 'PENDING', null, ''],
      [empsByCode['P18-004'], 'SICK', offsetDaysIso(-12), offsetDaysIso(-11), 2, '[DEMO] Medical recovery', 'APPROVED', hrUserId, 'Approved per HR demo policy'],
      [empsByCode['P18-005'], 'CASUAL', offsetDaysIso(3), offsetDaysIso(3), 1, '[DEMO] Personal errand', 'PENDING', null, ''],
      [empsByCode['P18-003'], 'CASUAL', offsetDaysIso(-25), offsetDaysIso(-25), 1, '[DEMO] Home maintenance appointment', 'APPROVED', hrUserId, 'Approved']
    ];
    for (const l of leaves) {
      await tx.query(
        `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days_count, reason, status, reviewed_by, review_note, reviewed_at, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $8::int IS NOT NULL THEN NOW() ELSE NULL END, TRUE)`,
        l
      );
    }

    // 5. Tasks
    const tasks = [
      ['[DEMO] Finalize Q4 Quarterly Compliance Checklist', 'Verify policy templates and department sign-offs.', empsByCode['P18-003'], adminUserId, 'HIGH', 'IN_PROGRESS', 65, offsetDaysIso(3), 'Completed 4 of 6 module checks.'],
      ['[DEMO] Audit Monthly Inventory Reorder Thresholds', 'Cross-check safety stock buffers for demo catalog SKUs.', empsByCode['P18-004'], adminUserId, 'URGENT', 'TODO', 15, offsetDaysIso(-1), 'Waiting on supplier lead-time confirmation.'],
      ['[DEMO] Refresh Internal Onboarding Handbook', 'Update remote workspace guidelines for demo handbook.', empsByCode['P18-005'], hrUserId, 'MEDIUM', 'REVIEW', 90, offsetDaysIso(5), 'Draft uploaded for HR review.'],
      ['[DEMO] Optimize Payroll Export Summary Template', 'Ensure clean PDF/print formatting for employee payslips.', empsByCode['P18-003'], hrUserId, 'MEDIUM', 'COMPLETED', 100, offsetDaysIso(-4), 'Verified across Chrome and Firefox print views.'],
      ['[DEMO] Prepare Monthly Expense Variance Brief', 'Compile software and operations expense breakdown.', empsByCode['P18-004'], adminUserId, 'HIGH', 'COMPLETED', 100, offsetDaysIso(-6), 'Submitted to leadership portal.'],
      ['[DEMO] Design Accessibility Audit Component Cards', 'Check contrast ratios for light and dark UI modes.', empsByCode['P18-005'], adminUserId, 'HIGH', 'IN_PROGRESS', 50, offsetDaysIso(2), 'Dark mode contrast checks underway.']
    ];
    const insertedTaskIds = [];
    for (const t of tasks) {
      const r = await tx.query(
        `INSERT INTO tasks (title, description, assigned_to, assigned_by, priority, status, progress_percent, due_date, daily_update_note, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE) RETURNING id`,
        t
      );
      insertedTaskIds.push(r.rows[0].id);
    }

    // 6. Daily Work Updates
    await tx.query(
      `INSERT INTO daily_work_updates (employee_id, task_id, work_date, summary, blockers, hours_spent, is_demo)
       VALUES
       ($1, $2, $3, '[DEMO] Completed role-based endpoint integration tests and documented checklist progress.', 'None', 6.5, TRUE),
       ($4, $5, $6, '[DEMO] Reviewed stock depletion rate across workspace hardware demo SKUs.', 'Awaiting vendor restock ETA', 5.0, TRUE)`,
      [empsByCode['P18-003'], insertedTaskIds[0], offsetDaysIso(-1), empsByCode['P18-004'], insertedTaskIds[1], offsetDaysIso(-1)]
    );

    // 7. Payroll (current period + previous period)
    const currPeriod = periodLabel(0);
    const prevPeriod = periodLabel(1);
    for (const u of userDefs) {
      const empId = empsByCode[u.code];
      const allowances = Math.round(u.salary * 0.12);
      const deductions = Math.round(u.salary * 0.08);
      const net = u.salary + allowances - deductions;

      await tx.query(
        `INSERT INTO payroll (employee_id, pay_period, basic_salary, allowances, deductions, net_salary, payment_status, paid_at, payslip_ref, notes, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, 'PAID', NOW() - INTERVAL '25 days', $7, '[DEMO] Sample settled payroll record', TRUE)`,
        [empId, prevPeriod, u.salary, allowances, deductions, net, `DEMO-PAY-${prevPeriod}-${u.code}`]
      );
      await tx.query(
        `INSERT INTO payroll (employee_id, pay_period, basic_salary, allowances, deductions, net_salary, payment_status, paid_at, payslip_ref, notes, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', NULL, $7, '[DEMO] Sample scheduled payroll cycle', TRUE)`,
        [empId, currPeriod, u.salary, allowances, deductions, net, `DEMO-PAY-${currPeriod}-${u.code}`]
      );
    }

    // 8. Customers
    const custDefs = [
      ['Northstar Sample Group [DEMO]', 'Northstar Holdings (Demo)', 'billing@northstar-demo.invalid', '+1-555-0201', 'ACTIVE', 'Demo enterprise client account'],
      ['Crestline Retail Demo [DEMO]', 'Crestline Co. (Demo)', 'ops@crestline-demo.invalid', '+1-555-0202', 'ACTIVE', 'Demo recurring subscription account'],
      ['Horizon Studio Demo [DEMO]', 'Horizon Creative (Demo)', 'hello@horizon-demo.invalid', '+1-555-0203', 'PROSPECT', 'Demo onboarding evaluation'],
      ['Meridian Logistics Demo [DEMO]', 'Meridian Supply (Demo)', 'ap@meridian-demo.invalid', '+1-555-0204', 'ACTIVE', 'Demo quarterly service retainer']
    ];
    const custIds = [];
    for (const c of custDefs) {
      const r = await tx.query(
        `INSERT INTO customers (name, company, email, phone, status, notes, is_demo) VALUES ($1, $2, $3, $4, $5, $6, TRUE) RETURNING id`,
        c
      );
      custIds.push(r.rows[0].id);
    }

    // 9. Products & Inventory (includes low-stock & out-of-stock for AI low-stock prediction!)
    const prodDefs = [
      ['DEMO-SKU-101', 'P18 Workspace Seat License [DEMO]', 'Software', 49.00, 120, 20, 'ACTIVE'],
      ['DEMO-SKU-102', 'Smart Access Badge Kit [DEMO]', 'Hardware', 85.00, 7, 15, 'LOW_STOCK'],
      ['DEMO-SKU-103', 'Desk Terminal Dock Pro [DEMO]', 'Hardware', 210.00, 24, 10, 'ACTIVE'],
      ['DEMO-SKU-104', 'Biometric Attendance Sensor [DEMO]', 'Security', 340.00, 0, 5, 'OUT_OF_STOCK'],
      ['DEMO-SKU-105', 'Enterprise Audit Pack [DEMO]', 'Add-on', 149.00, 12, 15, 'LOW_STOCK']
    ];
    const prodIds = [];
    for (const p of prodDefs) {
      const r = await tx.query(
        `INSERT INTO products (sku, name, category, unit_price, stock_qty, reorder_level, status, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE) RETURNING id`,
        p
      );
      prodIds.push(r.rows[0].id);
    }

    // 10. Transactions across 5 months (INCOME & EXPENSE)
    const txDefs = [
      ['INCOME', 'Subscription Revenue', '[DEMO] Enterprise Seat Renewals - M-4', 18400, monthDateIso(4, 10), custIds[0], prodIds[0]],
      ['EXPENSE', 'Payroll & Operations', '[DEMO] Workforce Payroll & Benefits - M-4', 12900, monthDateIso(4, 24), null, null],
      ['INCOME', 'Subscription Revenue', '[DEMO] Commercial Retainer & Licenses - M-3', 21200, monthDateIso(3, 12), custIds[1], prodIds[0]],
      ['EXPENSE', 'Cloud & Infrastructure', '[DEMO] Managed Hosting & Tooling - M-3', 4200, monthDateIso(3, 18), null, null],
      ['EXPENSE', 'Payroll & Operations', '[DEMO] Monthly Staff Compensation - M-3', 13100, monthDateIso(3, 25), null, null],
      ['INCOME', 'Hardware & Deployment', '[DEMO] Terminal Hardware Batch - M-2', 24800, monthDateIso(2, 9), custIds[3], prodIds[2]],
      ['EXPENSE', 'Inventory Procurement', '[DEMO] Hardware Restock Order - M-2', 6400, monthDateIso(2, 14), null, prodIds[2]],
      ['EXPENSE', 'Payroll & Operations', '[DEMO] Monthly Staff Compensation - M-2', 13400, monthDateIso(2, 25), null, null],
      ['INCOME', 'Subscription Revenue', '[DEMO] Multi-Team SaaS Subscriptions - M-1', 27600, monthDateIso(1, 11), custIds[0], prodIds[0]],
      ['EXPENSE', 'Payroll & Operations', '[DEMO] Monthly Staff Compensation - M-1', 13800, monthDateIso(1, 25), null, null],
      ['EXPENSE', 'Marketing & Brand', '[DEMO] Digital Launch Campaign - M-1', 3900, monthDateIso(1, 27), null, null],
      ['INCOME', 'Subscription Revenue', '[DEMO] Active Workspace Renewals - Current', 31200, monthDateIso(0, 5), custIds[1], prodIds[0]],
      ['INCOME', 'Consulting & Setup', '[DEMO] Onboarding Implementation Fee - Current', 4500, monthDateIso(0, 12), custIds[3], prodIds[4]],
      ['EXPENSE', 'Cloud & Infrastructure', '[DEMO] Database & API Cloud Tier - Current', 4600, monthDateIso(0, 14), null, null],
      ['EXPENSE', 'Payroll & Operations', '[DEMO] Scheduled Workforce Payroll - Current', 14200, monthDateIso(0, 20), null, null]
    ];
    for (const t of txDefs) {
      await tx.query(
        `INSERT INTO transactions (tx_type, category, title, amount, tx_date, customer_id, product_id, created_by, notes, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '[DEMO] Sample ledger entry for evaluation', TRUE)`,
        [t[0], t[1], t[2], t[3], t[4], t[5], t[6], adminUserId]
      );
    }

    // 11. Announcements
    const annDefs = [
      ['[DEMO] Welcome to P18 Workspace Portal', 'This environment contains clearly marked [DEMO] sample records for evaluating Admin, HR Manager, and Employee workflows.', 'ALL', 'IMPORTANT', adminUserId],
      ['[DEMO] Monthly Attendance Cutoff Notice', 'Please verify your check-in and check-out logs before the 28th of the month for payroll verification.', 'EMPLOYEE', 'NORMAL', hrUserId],
      ['[DEMO] HR Leave Review SLA Reminder', 'Pending leave requests should be reviewed within 48 business hours to maintain team scheduling clarity.', 'HR_MANAGER', 'IMPORTANT', adminUserId]
    ];
    for (const a of annDefs) {
      await tx.query(
        `INSERT INTO announcements (title, content, audience, priority, created_by, is_demo) VALUES ($1, $2, $3, $4, $5, TRUE)`,
        a
      );
    }

    // 12. Meetings
    const meetDefs = [
      ['[DEMO] Weekly Operations Sync', 'Review task milestones, pending leaves, and sprint priorities.', offsetDaysIso(1), '10:00', '10:45', 'Room A / Video Link [DEMO]', adminUserId, depts.ENG, 'ALL'],
      ['[DEMO] HR Policy & Onboarding Calibration', 'Finalize Q1 leave workflow guidelines.', offsetDaysIso(2), '14:00', '15:00', 'HR Conference Link [DEMO]', hrUserId, depts.HR, 'HR_MANAGER'],
      ['[DEMO] Engineering Architecture Standup', 'Verify API security tests and UI responsiveness.', offsetDaysIso(0), '16:00', '16:30', 'Virtual Dev Room [DEMO]', adminUserId, depts.ENG, 'EMPLOYEE']
    ];
    for (const m of meetDefs) {
      await tx.query(
        `INSERT INTO meetings (title, description, meeting_date, start_time, end_time, location_or_link, organizer_id, department_id, audience, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)`,
        m
      );
    }

    // 13. Documents (role-scoped)
    const docDefs = [
      ['[DEMO] Employee Handbook & Code of Conduct', 'HR Policy', 'Standard workplace norms, remote etiquette, and escalation paths.', 'Demo Document Content: Covers work hours (09:00-17:30), leave application steps, and IT security basics. Replace with your organization policy.', 'ALL', hrUserId],
      ['[DEMO] Security & Access Control Guidelines', 'IT Security', 'Role-based permissions and password hygiene checklist.', 'Demo Document Content: Explains least-privilege access across Admin, HR Manager, and Employee portals.', 'ALL', adminUserId],
      ['[DEMO] HR Leave & Appraisal Evaluation Rubric', 'HR Operations', 'Internal guidelines for HR Manager reviews.', 'Demo Document Content: Restricted to HR Manager and Admin accounts for leave approval and performance check-ins.', 'HR_MANAGER', hrUserId],
      ['[DEMO] Financial Controls & Ledger Policy', 'Finance', 'Executive guidelines for P&L sign-off and inventory procurement.', 'Demo Document Content: Restricted to Admin role for financial approvals and vendor ledger reconciliation.', 'ADMIN', adminUserId]
    ];
    for (const d of docDefs) {
      await tx.query(
        `INSERT INTO documents (title, category, description, content_summary, access_role, uploaded_by, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
        d
      );
    }

    // 14. Notifications
    const notifDefs = [
      [emp1UserId, 'EMPLOYEE', 'TASK', '[DEMO] Task Assigned: Compliance Checklist', 'You have an active high-priority task due in 3 days.', false, 'tasks'],
      [emp1UserId, 'EMPLOYEE', 'ATTENDANCE', '[DEMO] Daily Check-In Reminder', 'Remember to record your attendance check-in when starting work.', false, 'attendance'],
      [hrUserId, 'HR_MANAGER', 'LEAVE', '[DEMO] 2 Leave Requests Pending Review', 'Rohan Sharma and Priya Nair have pending leave requests awaiting HR action.', false, 'leaves'],
      [adminUserId, 'ADMIN', 'BUSINESS_ALERT', '[DEMO] Low Stock Alert Detected', '3 inventory SKUs are below reorder threshold (1 out of stock).', false, 'business'],
      [null, 'ALL', 'ANNOUNCEMENT', '[DEMO] Portal Evaluation Notice', 'Sample records are marked [DEMO] and stored in PostgreSQL.', false, 'announcements']
    ];
    for (const n of notifDefs) {
      await tx.query(
        `INSERT INTO notifications (user_id, target_role, type, title, message, is_read, link_section, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
        n
      );
    }
  });

  return { seeded: true };
}

module.exports = { seedDemoData };
