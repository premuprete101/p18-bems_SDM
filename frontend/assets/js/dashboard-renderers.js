(function initDashboardRenderers() {
  const esc = (v) => window.P18_API.escapeHtml(v);
  const fmtMoney = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fmtDate = (d) => (d ? String(d).slice(0, 10) : '—');

  function badge(text, tone = 'slate') {
    const map = {
      green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
      teal: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
      amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
      red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
      navy: 'bg-slate-200 text-p18-navy dark:bg-slate-800 dark:text-slate-200',
      slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
    };
    return `<span class="p18-badge ${map[tone] || map.slate}">${esc(text)}</span>`;
  }

  function statusTone(status) {
    const s = String(status || '').toUpperCase();
    if (['ACTIVE', 'APPROVED', 'PAID', 'COMPLETED', 'PRESENT', 'HEALTHY'].includes(s)) return 'green';
    if (['REMOTE', 'IN_PROGRESS', 'REVIEW', 'LOW', 'PROSPECT'].includes(s)) return 'teal';
    if (['PENDING', 'LATE', 'HALF_DAY', 'LOW_STOCK', 'LOW_STOCK_WARNING', 'WATCHLIST', 'MEDIUM', 'ON_LEAVE', 'TODO'].includes(s)) return 'amber';
    if (['REJECTED', 'ABSENT', 'INACTIVE', 'OUT_OF_STOCK', 'CRITICAL_OUT_OF_STOCK', 'HIGH', 'URGENT'].includes(s)) return 'red';
    return 'slate';
  }

  function kpiCard(title, value, sub, icon, accent = 'text-p18-teal') {
    return `
      <div class="p18-card p-5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold uppercase tracking-wide text-p18-muted dark:text-slate-400">${esc(title)}</span>
          <i data-lucide="${esc(icon)}" class="h-5 w-5 ${accent}"></i>
        </div>
        <p class="mt-2 font-display text-2xl font-extrabold text-p18-navy dark:text-white">${esc(value)}</p>
        <p class="mt-1 text-xs text-p18-muted dark:text-slate-400">${esc(sub)}</p>
      </div>
    `;
  }

  function renderOverview(data, user) {
    const m = data.metrics || {};
    if (user.role === 'ADMIN') {
      const inquiriesHtml = (data.recentInquiries || []).length
        ? data.recentInquiries
            .map(
              (inq) => `
            <div class="flex items-start justify-between gap-3 py-2.5">
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-p18-navy dark:text-white">${esc(inq.subject)}</p>
                <p class="truncate text-xs text-p18-muted dark:text-slate-400">${esc(inq.full_name)} (${esc(inq.email)})</p>
              </div>
              <span class="shrink-0 text-xs text-p18-muted">${fmtDate(inq.created_at)}</span>
            </div>`
            )
            .join('')
        : '<p class="py-4 text-xs text-p18-muted">No contact inquiries recorded yet.</p>';

      return `
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          ${kpiCard('Total Employees', `${m.activeEmployees ?? 0} / ${m.totalEmployees ?? 0}`, 'Active vs total workforce [DEMO]', 'users')}
          ${kpiCard('Total Revenue', fmtMoney(m.totalRevenue), 'Stored income ledger [DEMO]', 'trending-up', 'text-p18-success')}
          ${kpiCard('Total Expenses', fmtMoney(m.totalExpenses), 'Stored expense ledger [DEMO]', 'credit-card', 'text-amber-600')}
          ${kpiCard('Net Profit', fmtMoney(m.netProfit), 'Revenue minus expenses [DEMO]', 'wallet', m.netProfit >= 0 ? 'text-p18-success' : 'text-red-600')}
          ${kpiCard('Pending Tasks', m.pendingTasks ?? 0, `${m.completedTasks ?? 0} completed out of ${m.totalTasks ?? 0}`, 'check-square')}
          ${kpiCard('Today Attendance', `${m.presentToday ?? 0} Present`, `${m.pendingLeaves ?? 0} leaves pending | ${m.lowStockCount ?? 0} low stock SKUs`, 'clock')}
        </div>

        <div class="grid gap-6 lg:grid-cols-12">
          <div class="p18-card p-6 lg:col-span-8">
            <div class="flex items-center justify-between">
              <div>
                <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Monthly Revenue vs Expenses [DEMO]</h2>
                <p class="text-xs text-p18-muted dark:text-slate-400">Aggregated directly from stored PostgreSQL transactions</p>
              </div>
            </div>
            <div class="relative mt-4 h-64 w-full"><canvas id="overview-finance-chart"></canvas></div>
          </div>

          <div class="p18-card p-6 lg:col-span-4">
            <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Task Status Split</h2>
            <p class="text-xs text-p18-muted dark:text-slate-400">Active vs completed workload</p>
            <div class="relative mt-4 h-64 w-full"><canvas id="overview-task-chart"></canvas></div>
          </div>
        </div>

        <div class="p18-card p-6">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Recent Public Contact Inquiries</h2>
          <div class="mt-3 divide-y divide-p18-border dark:divide-slate-800">${inquiriesHtml}</div>
        </div>
      `;
    }

    if (user.role === 'HR_MANAGER') {
      return `
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          ${kpiCard('Active Employees', `${m.activeEmployees ?? 0} / ${m.totalEmployees ?? 0}`, `${m.onLeaveEmployees ?? 0} currently on leave [DEMO]`, 'users')}
          ${kpiCard('Present Today', m.presentToday ?? 0, `${m.absentToday ?? 0} marked absent today`, 'clock', 'text-p18-success')}
          ${kpiCard('Pending Leaves', m.pendingLeaves ?? 0, `${m.approvedLeaves ?? 0} approved leaves total`, 'calendar-check', 'text-amber-600')}
          ${kpiCard('Open Tasks', m.pendingTasks ?? 0, `${m.completedTasks ?? 0} completed tasks`, 'list-checks')}
        </div>

        <div class="grid gap-6 lg:grid-cols-12">
          <div class="p18-card p-6 lg:col-span-7">
            <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Active Headcount by Department</h2>
            <div class="relative mt-4 h-64 w-full"><canvas id="overview-dept-chart"></canvas></div>
          </div>
          <div class="p18-card p-6 lg:col-span-5">
            <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Leave Requests Breakdown</h2>
            <div class="relative mt-4 h-64 w-full"><canvas id="overview-leave-chart"></canvas></div>
          </div>
        </div>
      `;
    }

    const att = m.todayAttendance;
    const attText = att
      ? `${att.status} (${att.check_in || '—'}${att.check_out ? ` - ${att.check_out}` : ''})`
      : 'Not checked in yet';
    const latestPay = m.latestPayroll;

    return `
      <div class="p18-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <span class="text-xs font-bold uppercase tracking-wider text-p18-teal">Welcome back</span>
          <h2 class="mt-1 font-display text-xl font-bold text-p18-navy dark:text-white">${esc(user.fullName)}</h2>
          <p class="text-sm text-p18-muted dark:text-slate-400">Today's Attendance: <strong>${esc(attText)}</strong></p>
        </div>
        <div class="flex flex-wrap gap-2.5">
          <button type="button" data-action="check-in" data-mode="PRESENT" class="p18-btn-primary">Check In (Office)</button>
          <button type="button" data-action="check-in" data-mode="REMOTE" class="p18-btn-secondary">Check In (Remote)</button>
          <button type="button" data-action="check-out" class="p18-btn-teal">Check Out</button>
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        ${kpiCard('Hours This Month', `${m.monthHoursWorked ?? 0} hrs`, `${m.monthDaysLogged ?? 0} shift(s) logged`, 'clock')}
        ${kpiCard('My Tasks', `${m.openTasks ?? 0} Open`, `${m.completedTasks ?? 0} completed (${m.totalTasks ?? 0} total)`, 'check-square')}
        ${kpiCard('My Leaves', `${m.pendingLeaves ?? 0} Pending`, `${m.approvedLeaves ?? 0} approved request(s)`, 'calendar-days')}
        ${kpiCard('Latest Net Pay', latestPay ? fmtMoney(latestPay.net_salary) : '—', latestPay ? `${latestPay.pay_period} (${latestPay.payment_status})` : 'No payroll yet', 'wallet', 'text-p18-success')}
      </div>

      <div class="grid gap-4 sm:grid-cols-3">
        <button type="button" data-nav-jump="tasks" class="p18-card p-5 text-left hover:border-p18-teal">
          <p class="text-sm font-bold text-p18-navy dark:text-white">Update Task Progress &rarr;</p>
          <p class="mt-1 text-xs text-p18-muted dark:text-slate-400">Manage assigned deliverables and submit daily updates.</p>
        </button>
        <button type="button" data-nav-jump="leaves" class="p18-card p-5 text-left hover:border-p18-teal">
          <p class="text-sm font-bold text-p18-navy dark:text-white">Apply for Leave &rarr;</p>
          <p class="mt-1 text-xs text-p18-muted dark:text-slate-400">Submit leave requests and track HR approval status.</p>
        </button>
        <button type="button" data-nav-jump="documents" class="p18-card p-5 text-left hover:border-p18-teal">
          <p class="text-sm font-bold text-p18-navy dark:text-white">Company Docs &amp; Meetings &rarr;</p>
          <p class="mt-1 text-xs text-p18-muted dark:text-slate-400">${m.upcomingMeetings ?? 0} upcoming meeting(s) | ${m.announcementsCount ?? 0} announcement(s)</p>
        </button>
      </div>
    `;
  }

  function renderProfile(emp) {
    return `
      <div class="grid gap-6 lg:grid-cols-12">
        <section class="p18-card p-6 lg:col-span-7">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-p18-border pb-4 dark:border-slate-800">
            <div>
              <h2 class="font-display text-lg font-bold text-p18-navy dark:text-white">${esc(emp.full_name)}</h2>
              <p class="text-sm text-p18-teal">${esc(emp.job_title)} &bull; ${esc(emp.employee_code)}</p>
            </div>
            ${badge(emp.status, statusTone(emp.status))}
          </div>

          <dl class="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div><dt class="text-xs text-p18-muted">Email</dt><dd class="font-medium">${esc(emp.email)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Role</dt><dd class="font-medium">${esc(emp.role)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Department</dt><dd class="font-medium">${esc(emp.department_name || 'Unassigned')}</dd></div>
            <div><dt class="text-xs text-p18-muted">Employment Type</dt><dd class="font-medium">${esc(emp.employment_type)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Join Date</dt><dd class="font-medium">${fmtDate(emp.join_date)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Location</dt><dd class="font-medium">${esc(emp.location || '—')}</dd></div>
            <div><dt class="text-xs text-p18-muted">Phone</dt><dd class="font-medium">${esc(emp.phone || '—')}</dd></div>
            <div><dt class="text-xs text-p18-muted">Base Monthly Salary</dt><dd class="font-semibold text-p18-navy dark:text-white">${fmtMoney(emp.base_salary)}</dd></div>
          </dl>
        </section>

        <section class="p18-card p-6 lg:col-span-5">
          <h2 class="font-display text-lg font-bold text-p18-navy dark:text-white">Change Account Password</h2>
          <p class="mt-1 text-xs text-p18-muted dark:text-slate-400">Passwords are hashed securely on the server with bcrypt.</p>
          <form id="change-password-form" class="mt-4 space-y-4">
            <div>
              <label for="cp-current" class="p18-label">Current Password</label>
              <input id="cp-current" name="currentPassword" type="password" required class="p18-input" />
            </div>
            <div>
              <label for="cp-new" class="p18-label">New Password (min 8 chars)</label>
              <input id="cp-new" name="newPassword" type="password" required minlength="8" class="p18-input" />
            </div>
            <button type="submit" class="p18-btn-primary w-full">Update Password</button>
          </form>
        </section>
      </div>
    `;
  }

  function renderEmployees(employees, departments, filters) {
    const deptOptions = departments
      .map((d) => `<option value="${d.id}" ${String(filters.departmentId) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`)
      .join('');

    const rows = employees.length
      ? employees
          .map(
            (e) => `
          <tr class="border-t border-p18-border dark:border-slate-800">
            <td class="px-4 py-3 font-mono text-xs">${esc(e.employee_code)}</td>
            <td class="px-4 py-3">
              <p class="font-semibold text-p18-navy dark:text-white">${esc(e.full_name)}</p>
              <p class="text-xs text-p18-muted">${esc(e.email)}</p>
            </td>
            <td class="px-4 py-3 text-sm">${esc(e.department_name || '—')}</td>
            <td class="px-4 py-3 text-sm">${esc(e.job_title)}</td>
            <td class="px-4 py-3">${badge(e.role, 'navy')}</td>
            <td class="px-4 py-3">${badge(e.status, statusTone(e.status))}</td>
            <td class="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
              <button type="button" data-action="view-employee" data-id="${e.id}" class="rounded border border-p18-border px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">View</button>
              <button type="button" data-action="edit-employee" data-id="${e.id}" class="rounded border border-p18-border px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">Edit</button>
              <button type="button" data-action="toggle-emp-status" data-id="${e.id}" data-next="${e.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE'}" class="rounded border px-2.5 py-1 text-xs font-semibold ${e.status === 'INACTIVE' ? 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300' : 'border-red-200 text-red-700 dark:border-red-900 dark:text-red-300'}">${e.status === 'INACTIVE' ? 'Activate' : 'Deactivate'}</button>
            </td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="7" class="px-4 py-6 text-center text-sm text-p18-muted">No matching employees found.</td></tr>';

    return `
      <div class="p18-card p-5">
        <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div class="flex flex-1 flex-wrap gap-2.5">
            <input id="emp-search-input" type="search" value="${esc(filters.search || '')}" placeholder="Search name, email, code, title..." class="p18-input max-w-xs" />
            <select id="emp-dept-filter" class="p18-input max-w-[200px]">
              <option value="">All Departments</option>
              ${deptOptions}
            </select>
            <select id="emp-status-filter" class="p18-input max-w-[160px]">
              <option value="">All Statuses</option>
              <option value="ACTIVE" ${filters.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option>
              <option value="ON_LEAVE" ${filters.status === 'ON_LEAVE' ? 'selected' : ''}>ON_LEAVE</option>
              <option value="INACTIVE" ${filters.status === 'INACTIVE' ? 'selected' : ''}>INACTIVE</option>
            </select>
            <button type="button" id="emp-filter-btn" class="p18-btn-secondary">Filter</button>
          </div>
          <button type="button" data-action="open-add-employee" class="p18-btn-primary shrink-0">+ Add Employee</button>
        </div>

        <div class="mt-5 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70 dark:text-slate-400">
              <tr>
                <th class="px-4 py-3">Code</th>
                <th class="px-4 py-3">Employee</th>
                <th class="px-4 py-3">Department</th>
                <th class="px-4 py-3">Title</th>
                <th class="px-4 py-3">Role</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAttendance(myData, teamData, employees, user) {
    const isManager = user.role === 'ADMIN' || user.role === 'HR_MANAGER';
    const sum = myData.monthlySummary || { days_present: 0, days_absent: 0, total_hours: 0 };

    const myRows = (myData.records || []).length
      ? myData.records
          .map(
            (r) => `
          <tr class="border-t border-p18-border dark:border-slate-800">
            <td class="px-4 py-2.5 text-sm font-medium">${fmtDate(r.work_date)}</td>
            <td class="px-4 py-2.5 text-sm">${esc(r.check_in || '—')}</td>
            <td class="px-4 py-2.5 text-sm">${esc(r.check_out || '—')}</td>
            <td class="px-4 py-2.5 text-sm">${esc(r.hours_worked)} hrs</td>
            <td class="px-4 py-2.5">${badge(r.status, statusTone(r.status))}</td>
            <td class="px-4 py-2.5 text-xs text-p18-muted">${esc(r.notes || '')}</td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="6" class="px-4 py-5 text-center text-sm text-p18-muted">No attendance records yet.</td></tr>';

    let managerBlock = '';
    if (isManager && teamData) {
      const empOptions = employees.map((e) => `<option value="${e.id}">${esc(e.full_name)} (${esc(e.employee_code)})</option>`).join('');
      const teamRows = (teamData.records || [])
        .map(
          (r) => `
        <tr class="border-t border-p18-border dark:border-slate-800">
          <td class="px-4 py-2.5 text-sm font-medium">${esc(r.full_name)} <span class="font-mono text-xs text-p18-muted">(${esc(r.employee_code)})</span></td>
          <td class="px-4 py-2.5 text-sm">${fmtDate(r.work_date)}</td>
          <td class="px-4 py-2.5 text-sm">${esc(r.check_in || '—')} - ${esc(r.check_out || '—')}</td>
          <td class="px-4 py-2.5 text-sm">${esc(r.hours_worked)} hrs</td>
          <td class="px-4 py-2.5">${badge(r.status, statusTone(r.status))}</td>
        </tr>`
        )
        .join('');

      const reportRows = (teamData.report30Days || [])
        .map(
          (rep) => `
        <tr class="border-t border-p18-border dark:border-slate-800">
          <td class="px-4 py-2.5 text-sm font-medium">${esc(rep.full_name)} (${esc(rep.employee_code)})</td>
          <td class="px-4 py-2.5 text-sm text-p18-success font-semibold">${rep.present_days}</td>
          <td class="px-4 py-2.5 text-sm text-red-600 font-semibold">${rep.absent_days}</td>
          <td class="px-4 py-2.5 text-sm font-semibold">${rep.total_hours} hrs</td>
        </tr>`
        )
        .join('');

      managerBlock = `
        <div class="grid gap-6 lg:grid-cols-12">
          <section class="p18-card p-6 lg:col-span-5">
            <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Record / Update Employee Attendance</h2>
            <form id="manual-attendance-form" class="mt-4 space-y-3">
              <div><label class="p18-label">Employee</label><select name="employeeId" required class="p18-input">${empOptions}</select></div>
              <div class="grid grid-cols-2 gap-3">
                <div><label class="p18-label">Date</label><input type="date" name="workDate" required value="${new Date().toISOString().slice(0, 10)}" class="p18-input" /></div>
                <div><label class="p18-label">Status</label><select name="status" class="p18-input"><option value="PRESENT">PRESENT</option><option value="REMOTE">REMOTE</option><option value="LATE">LATE</option><option value="HALF_DAY">HALF_DAY</option><option value="ABSENT">ABSENT</option></select></div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div><label class="p18-label">Check In</label><input type="time" name="checkIn" value="09:00" class="p18-input" /></div>
                <div><label class="p18-label">Check Out</label><input type="time" name="checkOut" value="17:30" class="p18-input" /></div>
              </div>
              <div><label class="p18-label">Notes</label><input type="text" name="notes" class="p18-input" placeholder="Optional note" /></div>
              <button type="submit" class="p18-btn-primary w-full">Save Attendance Record</button>
            </form>
          </section>

          <section class="p18-card p-6 lg:col-span-7">
            <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">30-Day Workforce Attendance Summary</h2>
            <div class="mt-4 overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
                  <tr><th class="px-4 py-2.5">Employee</th><th class="px-4 py-2.5">Present</th><th class="px-4 py-2.5">Absent</th><th class="px-4 py-2.5">Hours</th></tr>
                </thead>
                <tbody>${reportRows}</tbody>
              </table>
            </div>
          </section>
        </div>

        <section class="p18-card p-6">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Recent Team Attendance Logs</h2>
          <div class="mt-4 overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
                <tr><th class="px-4 py-2.5">Employee</th><th class="px-4 py-2.5">Date</th><th class="px-4 py-2.5">Shift</th><th class="px-4 py-2.5">Hours</th><th class="px-4 py-2.5">Status</th></tr>
              </thead>
              <tbody>${teamRows}</tbody>
            </table>
          </div>
        </section>
      `;
    }

    return `
      <div class="p18-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <h2 class="font-display text-lg font-bold text-p18-navy dark:text-white">My Attendance &amp; Working Hours</h2>
          <p class="text-sm text-p18-muted dark:text-slate-400">This Month: <strong>${sum.days_present}</strong> present day(s), <strong>${sum.total_hours}</strong> total hours worked.</p>
        </div>
        <div class="flex flex-wrap gap-2.5">
          <button type="button" data-action="check-in" data-mode="PRESENT" class="p18-btn-primary">Check In</button>
          <button type="button" data-action="check-in" data-mode="REMOTE" class="p18-btn-secondary">Check In Remote</button>
          <button type="button" data-action="check-out" class="p18-btn-teal">Check Out</button>
        </div>
      </div>

      <section class="p18-card p-6">
        <h3 class="font-display text-base font-bold text-p18-navy dark:text-white">My Recent Attendance Log</h3>
        <div class="mt-4 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
              <tr><th class="px-4 py-2.5">Date</th><th class="px-4 py-2.5">In</th><th class="px-4 py-2.5">Out</th><th class="px-4 py-2.5">Hours</th><th class="px-4 py-2.5">Status</th><th class="px-4 py-2.5">Notes</th></tr>
            </thead>
            <tbody>${myRows}</tbody>
          </table>
        </div>
      </section>

      ${managerBlock}
    `;
  }

  function renderLeaves(leaves, user) {
    const canReview = user.role === 'ADMIN' || user.role === 'HR_MANAGER';
    const rows = leaves.length
      ? leaves
          .map((l) => {
            const actionBtns = canReview && l.status === 'PENDING'
              ? `<div class="flex gap-1.5">
                  <button type="button" data-action="review-leave" data-id="${l.id}" data-decision="APPROVED" class="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700">Approve</button>
                  <button type="button" data-action="review-leave" data-id="${l.id}" data-decision="REJECTED" class="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700">Reject</button>
                 </div>`
              : `<span class="text-xs text-p18-muted">${esc(l.reviewed_by_name || (l.status === 'PENDING' ? 'Awaiting review' : 'Reviewed'))}</span>`;

            return `
              <tr class="border-t border-p18-border dark:border-slate-800">
                <td class="px-4 py-3 text-sm font-medium">${esc(l.full_name)} <span class="text-xs text-p18-muted">(${esc(l.employee_code)})</span></td>
                <td class="px-4 py-3">${badge(l.leave_type, 'navy')}</td>
                <td class="px-4 py-3 text-sm">${fmtDate(l.start_date)} &rarr; ${fmtDate(l.end_date)} (${l.days_count}d)</td>
                <td class="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 max-w-xs">${esc(l.reason)}</td>
                <td class="px-4 py-3">${badge(l.status, statusTone(l.status))}</td>
                <td class="px-4 py-3">${actionBtns}</td>
              </tr>`;
          })
          .join('')
      : '<tr><td colspan="6" class="px-4 py-6 text-center text-sm text-p18-muted">No leave requests found.</td></tr>';

    return `
      <div class="grid gap-6 lg:grid-cols-12">
        <section class="p18-card p-6 lg:col-span-4">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Apply for Leave</h2>
          <form id="apply-leave-form" class="mt-4 space-y-3.5">
            <div>
              <label for="leave-type" class="p18-label">Leave Type</label>
              <select id="leave-type" name="leaveType" class="p18-input">
                <option value="ANNUAL">Annual Leave</option>
                <option value="CASUAL">Casual Leave</option>
                <option value="SICK">Sick Leave</option>
                <option value="UNPAID">Unpaid Leave</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label for="leave-start" class="p18-label">Start Date</label><input id="leave-start" name="startDate" type="date" required class="p18-input" /></div>
              <div><label for="leave-end" class="p18-label">End Date</label><input id="leave-end" name="endDate" type="date" required class="p18-input" /></div>
            </div>
            <div>
              <label for="leave-reason" class="p18-label">Reason</label>
              <textarea id="leave-reason" name="reason" rows="3" required minlength="5" class="p18-input" placeholder="Provide brief context..."></textarea>
            </div>
            <button type="submit" class="p18-btn-primary w-full">Submit Leave Request</button>
          </form>
        </section>

        <section class="p18-card p-6 lg:col-span-8">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">${canReview ? 'Team Leave Requests & History' : 'My Leave History'}</h2>
          <div class="mt-4 overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
                <tr><th class="px-4 py-2.5">Employee</th><th class="px-4 py-2.5">Type</th><th class="px-4 py-2.5">Dates</th><th class="px-4 py-2.5">Reason</th><th class="px-4 py-2.5">Status</th><th class="px-4 py-2.5">Review</th></tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  function renderTasks(tasks, dailyUpdates, employees, user) {
    const canAssign = user.role === 'ADMIN' || user.role === 'HR_MANAGER';
    const empOpts = employees.map((e) => `<option value="${e.id}">${esc(e.full_name)} (${esc(e.employee_code)})</option>`).join('');
    const taskOpts = tasks.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('');

    const assignPanel = canAssign
      ? `
      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Assign New Task</h2>
        <form id="assign-task-form" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="sm:col-span-2"><label class="p18-label">Task Title</label><input name="title" required minlength="3" class="p18-input" placeholder="e.g. Monthly inventory verification" /></div>
          <div><label class="p18-label">Assign To</label><select name="assignedTo" required class="p18-input">${empOpts}</select></div>
          <div><label class="p18-label">Priority</label><select name="priority" class="p18-input"><option value="LOW">LOW</option><option value="MEDIUM" selected>MEDIUM</option><option value="HIGH">HIGH</option><option value="URGENT">URGENT</option></select></div>
          <div class="sm:col-span-2 lg:col-span-3"><label class="p18-label">Description</label><input name="description" class="p18-input" placeholder="Deliverable instructions..." /></div>
          <div><label class="p18-label">Due Date</label><input name="dueDate" type="date" required class="p18-input" /></div>
          <div class="sm:col-span-2 lg:col-span-4"><button type="submit" class="p18-btn-primary">Assign Task</button></div>
        </form>
      </section>`
      : '';

    const taskCards = tasks.length
      ? tasks
          .map(
            (t) => `
          <article class="p18-card p-5 space-y-3" data-task-card="${t.id}">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 class="font-display text-base font-bold text-p18-navy dark:text-white">${esc(t.title)}</h3>
                <p class="text-xs text-p18-muted">Assignee: <strong>${esc(t.assignee_name)}</strong> (${esc(t.employee_code)}) &bull; Due: <strong>${fmtDate(t.due_date)}</strong></p>
              </div>
              <div class="flex items-center gap-2">
                ${badge(t.priority, statusTone(t.priority))}
                ${badge(t.status, statusTone(t.status))}
              </div>
            </div>
            <p class="text-sm text-slate-600 dark:text-slate-300">${esc(t.description || 'No description.')}</p>
            <div class="grid gap-3 pt-1 sm:grid-cols-12 sm:items-end">
              <div class="sm:col-span-3">
                <label class="p18-label text-xs">Status</label>
                <select data-task-status="${t.id}" class="p18-input py-1.5 text-xs">
                  <option value="TODO" ${t.status === 'TODO' ? 'selected' : ''}>TODO</option>
                  <option value="IN_PROGRESS" ${t.status === 'IN_PROGRESS' ? 'selected' : ''}>IN_PROGRESS</option>
                  <option value="REVIEW" ${t.status === 'REVIEW' ? 'selected' : ''}>REVIEW</option>
                  <option value="COMPLETED" ${t.status === 'COMPLETED' ? 'selected' : ''}>COMPLETED</option>
                </select>
              </div>
              <div class="sm:col-span-3">
                <label class="p18-label text-xs">Progress: <span data-task-pct-label="${t.id}">${t.progress_percent}</span>%</label>
                <input type="range" min="0" max="100" step="5" value="${t.progress_percent}" data-task-progress="${t.id}" class="w-full accent-p18-teal" />
              </div>
              <div class="sm:col-span-4">
                <label class="p18-label text-xs">Progress Note</label>
                <input type="text" value="${esc(t.daily_update_note || '')}" data-task-note="${t.id}" class="p18-input py-1.5 text-xs" placeholder="Status update note..." />
              </div>
              <div class="sm:col-span-2">
                <button type="button" data-action="save-task-progress" data-id="${t.id}" class="p18-btn-teal w-full py-2 text-xs">Save</button>
              </div>
            </div>
          </article>`
          )
          .join('')
      : '<div class="p18-card p-6 text-center text-sm text-p18-muted">No tasks found.</div>';

    const updateRows = dailyUpdates.length
      ? dailyUpdates
          .map(
            (u) => `
          <div class="border-t border-p18-border py-3 first:border-t-0 dark:border-slate-800">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-sm font-semibold text-p18-navy dark:text-white">${esc(u.full_name)} <span class="font-mono text-xs text-p18-muted">(${esc(u.employee_code)})</span></span>
              <span class="text-xs text-p18-muted">${fmtDate(u.work_date)} &bull; ${u.hours_spent} hrs</span>
            </div>
            ${u.task_title ? `<p class="mt-0.5 text-xs font-medium text-p18-teal">Task: ${esc(u.task_title)}</p>` : ''}
            <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">${esc(u.summary)}</p>
            <p class="mt-0.5 text-xs text-p18-muted">Blockers: ${esc(u.blockers || 'None')}</p>
          </div>`
          )
          .join('')
      : '<p class="text-sm text-p18-muted">No daily work updates submitted yet.</p>';

    return `
      ${assignPanel}
      <div class="space-y-4">${taskCards}</div>

      <div class="grid gap-6 lg:grid-cols-12">
        <section class="p18-card p-6 lg:col-span-5">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Submit Daily Work Update</h2>
          <form id="daily-update-form" class="mt-4 space-y-3">
            <div><label class="p18-label">Related Task (Optional)</label><select name="taskId" class="p18-input"><option value="">General Daily Work</option>${taskOpts}</select></div>
            <div><label class="p18-label">Work Summary</label><textarea name="summary" rows="3" required minlength="5" class="p18-input" placeholder="What did you accomplish today?"></textarea></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Hours Spent</label><input name="hoursSpent" type="number" step="0.5" min="0" max="24" value="7.5" class="p18-input" /></div>
              <div><label class="p18-label">Blockers</label><input name="blockers" type="text" value="None" class="p18-input" /></div>
            </div>
            <button type="submit" class="p18-btn-primary w-full">Submit Daily Update</button>
          </form>
        </section>

        <section class="p18-card p-6 lg:col-span-7">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Recent Daily Work Updates</h2>
          <div class="mt-3 max-h-96 overflow-y-auto">${updateRows}</div>
        </section>
      </div>
    `;
  }

  function renderPayroll(payrolls, employees, user) {
    const canManage = user.role === 'ADMIN' || user.role === 'HR_MANAGER';
    const empOpts = employees.map((e) => `<option value="${e.id}">${esc(e.full_name)} (${esc(e.employee_code)})</option>`).join('');

    const formSection = canManage
      ? `
      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Generate / Update Payroll Record</h2>
        <form id="create-payroll-form" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div><label class="p18-label">Employee</label><select name="employeeId" required class="p18-input">${empOpts}</select></div>
          <div><label class="p18-label">Pay Period (YYYY-MM)</label><input name="payPeriod" required pattern="\\d{4}-\\d{2}" value="${new Date().toISOString().slice(0, 7)}" class="p18-input" /></div>
          <div><label class="p18-label">Basic Salary</label><input name="basicSalary" type="number" step="0.01" min="0" required value="5000" class="p18-input" /></div>
          <div><label class="p18-label">Allowances</label><input name="allowances" type="number" step="0.01" min="0" value="500" class="p18-input" /></div>
          <div><label class="p18-label">Deductions</label><input name="deductions" type="number" step="0.01" min="0" value="350" class="p18-input" /></div>
          <div class="sm:col-span-2 lg:col-span-4"><input name="notes" class="p18-input" placeholder="Optional payroll notes..." /></div>
          <div><button type="submit" class="p18-btn-primary w-full">Save Payroll</button></div>
        </form>
      </section>`
      : '';

    const rows = payrolls.length
      ? payrolls
          .map(
            (p) => `
          <tr class="border-t border-p18-border dark:border-slate-800">
            <td class="px-4 py-3 font-mono text-xs">${esc(p.payslip_ref)}</td>
            ${canManage ? `<td class="px-4 py-3 text-sm font-medium">${esc(p.full_name || '')} (${esc(p.employee_code || '')})</td>` : ''}
            <td class="px-4 py-3 text-sm">${esc(p.pay_period)}</td>
            <td class="px-4 py-3 text-sm">${fmtMoney(p.basic_salary)}</td>
            <td class="px-4 py-3 text-sm text-p18-success">+${fmtMoney(p.allowances)}</td>
            <td class="px-4 py-3 text-sm text-red-600">-${fmtMoney(p.deductions)}</td>
            <td class="px-4 py-3 text-sm font-bold text-p18-navy dark:text-white">${fmtMoney(p.net_salary)}</td>
            <td class="px-4 py-3">${badge(p.payment_status, statusTone(p.payment_status))}</td>
            <td class="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
              <button type="button" data-action="download-payslip" data-id="${p.id}" data-ref="${esc(p.payslip_ref)}" class="rounded border border-p18-teal px-2.5 py-1 text-xs font-semibold text-p18-teal hover:bg-teal-50 dark:hover:bg-teal-950">Download Payslip</button>
              ${canManage && p.payment_status === 'PENDING' ? `<button type="button" data-action="mark-paid" data-id="${p.id}" class="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700">Mark Paid</button>` : ''}
            </td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="${canManage ? 9 : 8}" class="px-4 py-6 text-center text-sm text-p18-muted">No payroll records available.</td></tr>`;

    return `
      ${formSection}
      <section class="p18-card p-6">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">${canManage ? 'Organization Payroll & Payslips [DEMO]' : 'My Salary & Payslips [DEMO]'}</h2>
            <p class="text-xs text-p18-muted dark:text-slate-400">Strictly role-restricted: employees can view and download only their own statements.</p>
          </div>
        </div>
        <div class="mt-4 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
              <tr>
                <th class="px-4 py-2.5">Reference</th>
                ${canManage ? '<th class="px-4 py-2.5">Employee</th>' : ''}
                <th class="px-4 py-2.5">Period</th>
                <th class="px-4 py-2.5">Basic</th>
                <th class="px-4 py-2.5">Allowances</th>
                <th class="px-4 py-2.5">Deductions</th>
                <th class="px-4 py-2.5">Net Pay</th>
                <th class="px-4 py-2.5">Status</th>
                <th class="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderBusiness(pnl, transactions, products, customers) {
    const s = pnl.summary || { totalIncome: 0, totalExpense: 0, netProfit: 0, marginPct: 0 };

    const txRows = transactions
      .slice(0, 20)
      .map(
        (t) => `
      <tr class="border-t border-p18-border dark:border-slate-800">
        <td class="px-4 py-2.5 text-xs">${fmtDate(t.tx_date)}</td>
        <td class="px-4 py-2.5">${badge(t.tx_type, t.tx_type === 'INCOME' ? 'green' : 'red')}</td>
        <td class="px-4 py-2.5 text-sm font-medium">${esc(t.title)}</td>
        <td class="px-4 py-2.5 text-xs text-p18-muted">${esc(t.category)}</td>
        <td class="px-4 py-2.5 text-sm font-bold ${t.tx_type === 'INCOME' ? 'text-p18-success' : 'text-red-600'}">${t.tx_type === 'INCOME' ? '+' : '-'}${fmtMoney(t.amount)}</td>
      </tr>`
      )
      .join('');

    const prodRows = products
      .map(
        (p) => `
      <tr class="border-t border-p18-border dark:border-slate-800">
        <td class="px-4 py-2.5 font-mono text-xs">${esc(p.sku)}</td>
        <td class="px-4 py-2.5 text-sm font-medium">${esc(p.name)}</td>
        <td class="px-4 py-2.5 text-xs">${esc(p.category)}</td>
        <td class="px-4 py-2.5 text-sm">${fmtMoney(p.unit_price)}</td>
        <td class="px-4 py-2.5 text-sm font-semibold">${p.stock_qty} (min ${p.reorder_level})</td>
        <td class="px-4 py-2.5">${badge(p.status, statusTone(p.status))}</td>
        <td class="px-4 py-2.5 text-right whitespace-nowrap">
          <div class="inline-flex items-center gap-1.5">
            <input type="number" min="0" value="${p.stock_qty}" data-stock-input="${p.id}" aria-label="Stock quantity for ${esc(p.name)}" class="w-16 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900" />
            <button type="button" data-action="update-stock" data-id="${p.id}" class="rounded bg-p18-navy px-2.5 py-1 text-xs font-semibold text-white dark:bg-p18-teal">Update</button>
          </div>
        </td>
      </tr>`
      )
      .join('');

    const custRows = customers
      .map(
        (c) => `
      <tr class="border-t border-p18-border dark:border-slate-800">
        <td class="px-4 py-2.5 text-sm font-semibold">${esc(c.name)}</td>
        <td class="px-4 py-2.5 text-sm">${esc(c.company || '—')}</td>
        <td class="px-4 py-2.5 text-xs">${esc(c.email || '—')}</td>
        <td class="px-4 py-2.5 text-xs">${esc(c.phone || '—')}</td>
        <td class="px-4 py-2.5">${badge(c.status, statusTone(c.status))}</td>
      </tr>`
      )
      .join('');

    return `
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        ${kpiCard('Total Income [DEMO]', fmtMoney(s.totalIncome), 'Stored revenue entries', 'trending-up', 'text-p18-success')}
        ${kpiCard('Total Expenses [DEMO]', fmtMoney(s.totalExpense), 'Stored operational & payroll costs', 'trending-down', 'text-red-600')}
        ${kpiCard('Net Profit / Loss', fmtMoney(s.netProfit), 'Calculated Profit & Loss', 'wallet', s.netProfit >= 0 ? 'text-p18-success' : 'text-red-600')}
        ${kpiCard('Net Profit Margin', `${s.marginPct}%`, 'Profit divided by total income', 'percent')}
      </div>

      <div class="grid gap-6 lg:grid-cols-12">
        <section class="p18-card p-6 lg:col-span-5">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Record Income / Expense</h2>
          <form id="add-transaction-form" class="mt-4 space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Type</label><select name="txType" class="p18-input"><option value="INCOME">INCOME</option><option value="EXPENSE">EXPENSE</option></select></div>
              <div><label class="p18-label">Date</label><input name="txDate" type="date" required value="${new Date().toISOString().slice(0, 10)}" class="p18-input" /></div>
            </div>
            <div><label class="p18-label">Title</label><input name="title" required class="p18-input" placeholder="e.g. Monthly client retainer" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Category</label><input name="category" required class="p18-input" placeholder="e.g. Subscriptions" /></div>
              <div><label class="p18-label">Amount</label><input name="amount" type="number" step="0.01" min="0.01" required class="p18-input" /></div>
            </div>
            <button type="submit" class="p18-btn-primary w-full">Save Transaction</button>
          </form>
        </section>

        <section class="p18-card p-6 lg:col-span-7">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Monthly Profit &amp; Loss Trend [DEMO]</h2>
          <div class="relative mt-4 h-64 w-full"><canvas id="business-pnl-chart"></canvas></div>
        </section>
      </div>

      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Recent Financial Transactions</h2>
        <div class="mt-4 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
              <tr><th class="px-4 py-2.5">Date</th><th class="px-4 py-2.5">Type</th><th class="px-4 py-2.5">Title</th><th class="px-4 py-2.5">Category</th><th class="px-4 py-2.5">Amount</th></tr>
            </thead>
            <tbody>${txRows}</tbody>
          </table>
        </div>
      </section>

      <div class="grid gap-6 lg:grid-cols-12">
        <section class="p18-card p-6 lg:col-span-8">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Products &amp; Inventory [DEMO]</h2>
            <button type="button" data-action="open-add-product" class="p18-btn-secondary py-1.5 text-xs">+ Add Product</button>
          </div>
          <div class="mt-4 overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
                <tr><th class="px-4 py-2.5">SKU</th><th class="px-4 py-2.5">Product</th><th class="px-4 py-2.5">Cat</th><th class="px-4 py-2.5">Price</th><th class="px-4 py-2.5">Stock</th><th class="px-4 py-2.5">Status</th><th class="px-4 py-2.5 text-right">Adjust</th></tr>
              </thead>
              <tbody>${prodRows}</tbody>
            </table>
          </div>
        </section>

        <section class="p18-card p-6 lg:col-span-4">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Add Customer</h2>
          <form id="add-customer-form" class="mt-4 space-y-3">
            <div><label class="p18-label">Contact Name</label><input name="name" required class="p18-input" /></div>
            <div><label class="p18-label">Company</label><input name="company" class="p18-input" /></div>
            <div><label class="p18-label">Email</label><input name="email" type="email" class="p18-input" /></div>
            <div><label class="p18-label">Status</label><select name="status" class="p18-input"><option value="ACTIVE">ACTIVE</option><option value="PROSPECT">PROSPECT</option><option value="INACTIVE">INACTIVE</option></select></div>
            <button type="submit" class="p18-btn-primary w-full">Save Customer</button>
          </form>
        </section>
      </div>

      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Customer Directory [DEMO]</h2>
        <div class="mt-4 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
              <tr><th class="px-4 py-2.5">Name</th><th class="px-4 py-2.5">Company</th><th class="px-4 py-2.5">Email</th><th class="px-4 py-2.5">Phone</th><th class="px-4 py-2.5">Status</th></tr>
            </thead>
            <tbody>${custRows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderAnalytics(insights) {
    const fin = insights.financialSummary;
    const alertsHtml = (insights.alerts || []).length
      ? insights.alerts
          .map(
            (a) => `
          <div class="rounded-lg border border-p18-border p-4 dark:border-slate-800">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-bold text-p18-navy dark:text-white">${esc(a.title)}</span>
              ${badge(a.severity, statusTone(a.severity))}
            </div>
            <p class="mt-1 text-xs text-slate-600 dark:text-slate-300">${esc(a.detail)}</p>
          </div>`
          )
          .join('')
      : '<p class="text-sm text-p18-muted">No critical alerts detected in stored records.</p>';

    const summaryHtml = (insights.summaryPoints || []).map((p) => `<li class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300"><i data-lucide="check-circle-2" class="mt-0.5 h-4 w-4 shrink-0 text-p18-teal"></i><span>${esc(p)}</span></li>`).join('');

    const finBlock = fin
      ? `
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        ${kpiCard('Projected Next Income (Est.)', fmtMoney(fin.estimatedNextMonthRevenue), 'Rule-based linear trend estimate', 'sparkles')}
        ${kpiCard('Projected Next Expense (Est.)', fmtMoney(fin.estimatedNextMonthExpenses), 'Rule-based linear trend estimate', 'activity')}
        ${kpiCard('Current Net Margin', `${fin.profitMarginPct}%`, 'Calculated from stored transactions', 'pie-chart', 'text-p18-success')}
        ${kpiCard('MoM Revenue Change', fin.revenueMomPct !== null ? `${fin.revenueMomPct >= 0 ? '+' : ''}${fin.revenueMomPct}%` : 'N/A', 'Latest vs prior month', 'trending-up')}
      </div>
      <div class="grid gap-6 lg:grid-cols-12">
        <section class="p18-card p-6 lg:col-span-7">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Revenue &amp; Expense Trend Analysis [DEMO]</h2>
          <div class="relative mt-4 h-64 w-full"><canvas id="ai-trend-chart"></canvas></div>
        </section>
        <section class="p18-card p-6 lg:col-span-5">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Expense Analysis by Category</h2>
          <div class="relative mt-4 h-64 w-full"><canvas id="ai-expense-chart"></canvas></div>
        </section>
      </div>
      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Inventory Low-Stock Predictions (Rule-Based)</h2>
        <div class="mt-4 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
              <tr><th class="px-4 py-2.5">SKU</th><th class="px-4 py-2.5">Product</th><th class="px-4 py-2.5">Stock / Reorder</th><th class="px-4 py-2.5">Risk Tier</th><th class="px-4 py-2.5">Recommended Action</th></tr>
            </thead>
            <tbody>
              ${(insights.inventoryPredictions || [])
                .map(
                  (i) => `
                <tr class="border-t border-p18-border dark:border-slate-800">
                  <td class="px-4 py-2.5 font-mono text-xs">${esc(i.sku)}</td>
                  <td class="px-4 py-2.5 font-medium">${esc(i.name)}</td>
                  <td class="px-4 py-2.5">${i.stockQty} / min ${i.reorderLevel}</td>
                  <td class="px-4 py-2.5">${badge(i.riskLevel, statusTone(i.riskLevel))}</td>
                  <td class="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">${esc(i.estimatedAction)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>`
      : '';

    const taskEmpRows = (insights.taskInsights?.byEmployee || [])
      .map(
        (e) => `
      <tr class="border-t border-p18-border dark:border-slate-800">
        <td class="px-4 py-2.5 text-sm font-medium">${esc(e.full_name)} (${esc(e.employee_code)})</td>
        <td class="px-4 py-2.5 text-sm">${e.assigned_count}</td>
        <td class="px-4 py-2.5 text-sm text-p18-success font-semibold">${e.completed_count}</td>
        <td class="px-4 py-2.5 text-sm font-semibold">${e.avg_progress}%</td>
      </tr>`
      )
      .join('');

    return `
      <div class="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <strong>Engine Mode: ${esc(insights.engine)}</strong>
          <span class="rounded bg-white/80 px-2 py-0.5 text-xs font-semibold text-p18-navy dark:bg-slate-900 dark:text-teal-300">Data-Verified Estimates</span>
        </div>
        <p class="mt-1 text-xs">${esc(insights.isEstimateNotice)}</p>
      </div>

      ${finBlock}

      <div class="grid gap-6 lg:grid-cols-12">
        <section class="p18-card p-6 lg:col-span-6">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Smart Business Alerts</h2>
          <div class="mt-4 space-y-3">${alertsHtml}</div>
        </section>

        <section class="p18-card p-6 lg:col-span-6">
          <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Performance Summary</h2>
          <ul class="mt-4 space-y-3">${summaryHtml}</ul>
        </section>
      </div>

      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Employee Task Completion Insights</h2>
        <div class="mt-4 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-p18-muted dark:bg-slate-800/70">
              <tr><th class="px-4 py-2.5">Employee</th><th class="px-4 py-2.5">Assigned</th><th class="px-4 py-2.5">Completed</th><th class="px-4 py-2.5">Avg Progress</th></tr>
            </thead>
            <tbody>${taskEmpRows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderAnnouncements(announcements, user) {
    const canPost = user.role === 'ADMIN' || user.role === 'HR_MANAGER';
    const postForm = canPost
      ? `
      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Publish Announcement</h2>
        <form id="add-announcement-form" class="mt-4 grid gap-3 sm:grid-cols-3">
          <div class="sm:col-span-2"><label class="p18-label">Title</label><input name="title" required minlength="3" class="p18-input" /></div>
          <div><label class="p18-label">Audience</label><select name="audience" class="p18-input"><option value="ALL">ALL</option><option value="EMPLOYEE">EMPLOYEE</option><option value="HR_MANAGER">HR_MANAGER</option><option value="ADMIN">ADMIN</option></select></div>
          <div class="sm:col-span-2"><label class="p18-label">Message</label><textarea name="content" rows="2" required minlength="5" class="p18-input"></textarea></div>
          <div><label class="p18-label">Priority</label><select name="priority" class="p18-input"><option value="NORMAL">NORMAL</option><option value="IMPORTANT">IMPORTANT</option></select><button type="submit" class="p18-btn-primary mt-3 w-full">Publish</button></div>
        </form>
      </section>`
      : '';

    const cards = announcements.length
      ? announcements
          .map(
            (a) => `
          <article class="p18-card p-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-display text-base font-bold text-p18-navy dark:text-white">${esc(a.title)}</h3>
              <div class="flex gap-2">${badge(a.priority, a.priority === 'IMPORTANT' ? 'red' : 'teal')} ${badge(a.audience, 'navy')}</div>
            </div>
            <p class="mt-2 text-sm text-slate-600 dark:text-slate-300">${esc(a.content)}</p>
            <p class="mt-3 text-xs text-p18-muted">Posted by ${esc(a.author_name || 'System')} on ${fmtDate(a.created_at)}</p>
          </article>`
          )
          .join('')
      : '<div class="p18-card p-6 text-center text-sm text-p18-muted">No announcements available.</div>';

    return `${postForm}<div class="space-y-4">${cards}</div>`;
  }

  function renderMeetings(meetings, user) {
    const canSchedule = user.role === 'ADMIN' || user.role === 'HR_MANAGER';
    const schedForm = canSchedule
      ? `
      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Schedule Meeting</h2>
        <form id="add-meeting-form" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div><label class="p18-label">Meeting Title</label><input name="title" required class="p18-input" /></div>
          <div><label class="p18-label">Date</label><input name="meetingDate" type="date" required class="p18-input" /></div>
          <div><label class="p18-label">Audience</label><select name="audience" class="p18-input"><option value="ALL">ALL</option><option value="EMPLOYEE">EMPLOYEE</option><option value="HR_MANAGER">HR_MANAGER</option><option value="ADMIN">ADMIN</option></select></div>
          <div><label class="p18-label">Start Time</label><input name="startTime" type="time" required value="10:00" class="p18-input" /></div>
          <div><label class="p18-label">End Time</label><input name="endTime" type="time" required value="10:45" class="p18-input" /></div>
          <div><label class="p18-label">Location / Link</label><input name="locationOrLink" required class="p18-input" placeholder="Room B or Meet Link" /></div>
          <div class="sm:col-span-2 lg:col-span-3"><button type="submit" class="p18-btn-primary">Schedule Meeting</button></div>
        </form>
      </section>`
      : '';

    const list = meetings.length
      ? meetings
          .map(
            (m) => `
          <article class="p18-card p-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div class="flex items-center gap-2">
                <h3 class="font-display text-base font-bold text-p18-navy dark:text-white">${esc(m.title)}</h3>
                ${badge(m.audience, 'teal')}
              </div>
              <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">${esc(m.description || '')}</p>
              <p class="mt-1 text-xs text-p18-muted">Location/Link: <strong>${esc(m.location_or_link)}</strong> &bull; Organizer: ${esc(m.organizer_name || 'Leadership')}</p>
            </div>
            <div class="shrink-0 rounded-lg bg-slate-50 px-4 py-2 text-right dark:bg-slate-800">
              <p class="text-sm font-bold text-p18-navy dark:text-white">${fmtDate(m.meeting_date)}</p>
              <p class="text-xs text-p18-teal">${esc(m.start_time)} – ${esc(m.end_time)}</p>
            </div>
          </article>`
          )
          .join('')
      : '<div class="p18-card p-6 text-center text-sm text-p18-muted">No scheduled meetings.</div>';

    return `${schedForm}<div class="space-y-3.5">${list}</div>`;
  }

  function renderDocuments(documents, user) {
    const canUpload = user.role === 'ADMIN' || user.role === 'HR_MANAGER';
    const docForm = canUpload
      ? `
      <section class="p18-card p-6">
        <h2 class="font-display text-base font-bold text-p18-navy dark:text-white">Publish Company Document</h2>
        <form id="add-document-form" class="mt-4 grid gap-3 sm:grid-cols-3">
          <div><label class="p18-label">Title</label><input name="title" required class="p18-input" /></div>
          <div><label class="p18-label">Category</label><input name="category" required class="p18-input" placeholder="e.g. HR Policy" /></div>
          <div><label class="p18-label">Access Level</label><select name="accessRole" class="p18-input"><option value="ALL">ALL</option><option value="EMPLOYEE">EMPLOYEE</option><option value="HR_MANAGER">HR_MANAGER</option>${user.role === 'ADMIN' ? '<option value="ADMIN">ADMIN</option>' : ''}</select></div>
          <div class="sm:col-span-3"><label class="p18-label">Summary / Document Text</label><textarea name="contentSummary" rows="3" required minlength="10" class="p18-input"></textarea></div>
          <div><button type="submit" class="p18-btn-primary">Publish Document</button></div>
        </form>
      </section>`
      : '';

    const grid = documents.length
      ? documents
          .map(
            (d) => `
          <article class="p18-card flex flex-col justify-between p-5">
            <div>
              <div class="flex items-center justify-between gap-2">
                ${badge(d.category, 'teal')}
                ${badge(`Access: ${d.access_role}`, 'navy')}
              </div>
              <h3 class="mt-3 font-display text-base font-bold text-p18-navy dark:text-white">${esc(d.title)}</h3>
              <p class="mt-1.5 text-xs text-slate-600 dark:text-slate-300">${esc(d.description || d.content_summary.slice(0, 120))}</p>
            </div>
            <div class="mt-4 flex gap-2">
              <button type="button" data-action="view-doc" data-id="${d.id}" class="p18-btn-secondary flex-1 py-2 text-xs">Read</button>
              <button type="button" data-action="download-doc" data-id="${d.id}" data-title="${esc(d.title)}" class="p18-btn-primary flex-1 py-2 text-xs">Download</button>
            </div>
          </article>`
          )
          .join('')
      : '<div class="p18-card p-6 text-center text-sm text-p18-muted">No authorized documents found.</div>';

    return `${docForm}<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">${grid}</div>`;
  }

  window.P18_RENDER = {
    esc,
    badge,
    statusTone,
    fmtMoney,
    fmtDate,
    renderOverview,
    renderProfile,
    renderEmployees,
    renderAttendance,
    renderLeaves,
    renderTasks,
    renderPayroll,
    renderBusiness,
    renderAnalytics,
    renderAnnouncements,
    renderMeetings,
    renderDocuments
  };
})();
