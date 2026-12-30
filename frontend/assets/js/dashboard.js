document.addEventListener('DOMContentLoaded', async () => {
  const API = window.P18_API;
  const R = window.P18_RENDER;

  if (!API.getToken()) {
    window.location.replace('/login');
    return;
  }

  let currentUser;
  try {
    const meRes = await API.apiFetch('/api/auth/me');
    currentUser = meRes.user;
    API.setSession(API.getToken(), currentUser);
  } catch {
    API.clearSession();
    window.location.replace('/login');
    return;
  }

  const state = {
    section: 'overview',
    empFilters: { search: '', departmentId: '', status: '' },
    departments: [],
    employeesCache: [],
    docsCache: [],
    charts: []
  };

  const els = {
    sidebar: document.getElementById('dashboard-sidebar'),
    backdrop: document.getElementById('sidebar-backdrop'),
    openBtn: document.getElementById('sidebar-open-btn'),
    closeBtn: document.getElementById('sidebar-close-btn'),
    nav: document.getElementById('sidebar-nav'),
    roleBadge: document.getElementById('sidebar-role-badge'),
    userName: document.getElementById('sidebar-user-name'),
    userEmail: document.getElementById('sidebar-user-email'),
    pageHeading: document.getElementById('page-heading'),
    content: document.getElementById('dashboard-content'),
    toast: document.getElementById('dashboard-toast'),
    logoutBtn: document.getElementById('logout-btn'),
    notifBtn: document.getElementById('notif-toggle-btn'),
    notifDrawer: document.getElementById('notif-drawer'),
    notifList: document.getElementById('notif-list'),
    notifBadge: document.getElementById('notif-badge'),
    notifReadAll: document.getElementById('notif-read-all-btn'),
    modal: document.getElementById('p18-modal'),
    modalTitle: document.getElementById('p18-modal-title'),
    modalBody: document.getElementById('p18-modal-body'),
    modalClose: document.getElementById('p18-modal-close')
  };

  els.roleBadge.textContent = currentUser.role.replace('_', ' ');
  els.userName.textContent = currentUser.fullName;
  els.userEmail.textContent = currentUser.email;

  const NAV_ITEMS = [
    { id: 'overview', label: 'Overview', icon: 'layout-dashboard', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'profile', label: 'My Profile', icon: 'user-circle', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'employees', label: 'Employees', icon: 'users', roles: ['ADMIN', 'HR_MANAGER'] },
    { id: 'attendance', label: 'Attendance', icon: 'clock', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'leaves', label: 'Leave Requests', icon: 'calendar-check', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'tasks', label: 'Tasks & Updates', icon: 'check-square', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'payroll', label: 'Payroll & Payslips', icon: 'wallet', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'business', label: 'Business & P&L', icon: 'briefcase', roles: ['ADMIN'] },
    { id: 'analytics', label: 'AI Intelligence', icon: 'brain-circuit', roles: ['ADMIN', 'HR_MANAGER'] },
    { id: 'announcements', label: 'Announcements', icon: 'megaphone', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'meetings', label: 'Meetings', icon: 'video', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] },
    { id: 'documents', label: 'Documents', icon: 'file-text', roles: ['ADMIN', 'HR_MANAGER', 'EMPLOYEE'] }
  ];

  const allowedNav = NAV_ITEMS.filter((n) => n.roles.includes(currentUser.role));

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function showToast(msg, kind = 'success') {
    els.toast.classList.remove(
      'hidden', 'border-emerald-200', 'bg-emerald-50', 'text-emerald-800',
      'border-red-200', 'bg-red-50', 'text-red-800',
      'dark:border-emerald-800', 'dark:bg-emerald-950/60', 'dark:text-emerald-200',
      'dark:border-red-900', 'dark:bg-red-950/60', 'dark:text-red-200'
    );
    if (kind === 'success') {
      els.toast.classList.add('border-emerald-200', 'bg-emerald-50', 'text-emerald-800', 'dark:border-emerald-800', 'dark:bg-emerald-950/60', 'dark:text-emerald-200');
    } else {
      els.toast.classList.add('border-red-200', 'bg-red-50', 'text-red-800', 'dark:border-red-900', 'dark:bg-red-950/60', 'dark:text-red-200');
    }
    els.toast.textContent = msg;
    window.clearTimeout(els.toast._timer);
    els.toast._timer = window.setTimeout(() => els.toast.classList.add('hidden'), 5000);
  }

  function setSidebarOpen(open) {
    els.sidebar.classList.toggle('-translate-x-full', !open);
    els.backdrop.classList.toggle('hidden', !open);
  }

  els.openBtn.addEventListener('click', () => setSidebarOpen(true));
  els.closeBtn.addEventListener('click', () => setSidebarOpen(false));
  els.backdrop.addEventListener('click', () => setSidebarOpen(false));

  function openModal(title, bodyHtml) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = bodyHtml;
    els.modal.classList.remove('hidden');
    els.modal.classList.add('flex');
    refreshIcons();
  }

  function closeModal() {
    els.modal.classList.add('hidden');
    els.modal.classList.remove('flex');
    els.modalBody.innerHTML = '';
  }

  els.modalClose.addEventListener('click', closeModal);
  els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      setSidebarOpen(false);
      els.notifDrawer.classList.add('hidden');
      els.notifBtn.setAttribute('aria-expanded', 'false');
    }
  });

  function destroyCharts() {
    while (state.charts.length > 0) {
      const c = state.charts.pop();
      try { c.destroy(); } catch {}
    }
  }

  function chartColors() {
    const dark = document.documentElement.classList.contains('dark');
    return {
      text: dark ? '#CBD5E1' : '#475569',
      grid: dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 41, 66, 0.08)',
      navy: dark ? '#38BDF8' : '#0F2942',
      teal: '#0D9488',
      amber: '#D97706',
      green: '#16A34A',
      red: '#DC2626'
    };
  }

  function makeChart(canvasId, config) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !window.Chart) return;
    const chart = new window.Chart(canvas.getContext('2d'), config);
    state.charts.push(chart);
  }

  function renderSidebarNav() {
    els.nav.innerHTML = allowedNav
      .map((item) => {
        const active = item.id === state.section;
        return `
          <button type="button" data-nav-section="${item.id}" class="p18-sidebar-link ${active ? 'p18-sidebar-link-active' : ''}" ${active ? 'aria-current="page"' : ''}>
            <i data-lucide="${item.icon}" class="h-4 w-4 shrink-0"></i>
            <span>${R.esc(item.label)}</span>
          </button>`;
      })
      .join('');
    refreshIcons();
  }

  async function loadNotifications() {
    try {
      const res = await API.apiFetch('/api/notifications');
      const unread = res.unreadCount || 0;
      els.notifBadge.textContent = unread > 99 ? '99+' : String(unread);
      els.notifBadge.classList.toggle('hidden', unread === 0);

      if (!res.notifications || res.notifications.length === 0) {
        els.notifList.innerHTML = '<p class="p-4 text-xs text-p18-muted">No notifications yet.</p>';
        return;
      }

      els.notifList.innerHTML = res.notifications
        .map(
          (n) => `
        <div class="p-3.5 ${n.is_read ? 'opacity-65' : 'bg-teal-50/40 dark:bg-teal-950/20'}">
          <div class="flex items-start justify-between gap-2">
            <button type="button" data-action="open-notif" data-id="${n.id}" data-link="${R.esc(n.link_section || 'overview')}" class="text-left">
              <p class="text-xs font-bold text-p18-navy dark:text-white">${R.esc(n.title)}</p>
              <p class="mt-0.5 text-xs text-slate-600 dark:text-slate-300">${R.esc(n.message)}</p>
            </button>
            ${!n.is_read ? `<button type="button" data-action="read-notif" data-id="${n.id}" class="shrink-0 text-[11px] font-semibold text-p18-teal hover:underline">Read</button>` : ''}
          </div>
        </div>`
        )
        .join('');
    } catch {
      els.notifList.innerHTML = '<p class="p-4 text-xs text-red-500">Unable to load notifications.</p>';
    }
  }

  els.notifBtn.addEventListener('click', () => {
    const isHidden = els.notifDrawer.classList.contains('hidden');
    els.notifDrawer.classList.toggle('hidden', !isHidden);
    els.notifBtn.setAttribute('aria-expanded', String(isHidden));
    if (isHidden) loadNotifications();
  });

  els.notifReadAll.addEventListener('click', async () => {
    await API.apiFetch('/api/notifications/read-all', { method: 'PATCH' });
    await loadNotifications();
  });

  els.logoutBtn.addEventListener('click', async () => {
    try {
      await API.apiFetch('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {}
    API.clearSession();
    window.location.href = '/login';
  });

  async function ensureEmployeesCatalog() {
    if (currentUser.role === 'EMPLOYEE') return [];
    const [empRes, deptRes] = await Promise.all([
      API.apiFetch('/api/employees'),
      API.apiFetch('/api/employees/departments')
    ]);
    state.employeesCache = empRes.employees || [];
    state.departments = deptRes.departments || [];
    return state.employeesCache;
  }

  async function loadSection(sectionId) {
    const targetNav = allowedNav.find((n) => n.id === sectionId) || allowedNav[0];
    state.section = targetNav.id;
    els.pageHeading.textContent = targetNav.label;
    renderSidebarNav();
    setSidebarOpen(false);
    destroyCharts();
    els.content.innerHTML = '<div class="p18-card p-8 text-center text-sm text-p18-muted">Loading module...</div>';

    try {
      if (state.section === 'overview') {
        const data = await API.apiFetch('/api/dashboard/overview');
        els.content.innerHTML = R.renderOverview(data, currentUser);
        const c = chartColors();

        if (currentUser.role === 'ADMIN' && data.charts) {
          makeChart('overview-finance-chart', {
            type: 'bar',
            data: {
              labels: data.charts.monthlyFinancials.map((m) => m.month),
              datasets: [
                { label: 'Revenue', data: data.charts.monthlyFinancials.map((m) => m.revenue), backgroundColor: c.teal, borderRadius: 6 },
                { label: 'Expenses', data: data.charts.monthlyFinancials.map((m) => m.expenses), backgroundColor: c.navy, borderRadius: 6 }
              ]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: c.text } } },
              scales: {
                x: { ticks: { color: c.text }, grid: { display: false } },
                y: { ticks: { color: c.text }, grid: { color: c.grid } }
              }
            }
          });
          makeChart('overview-task-chart', {
            type: 'doughnut',
            data: {
              labels: data.charts.taskDistribution.map((t) => t.label),
              datasets: [{ data: data.charts.taskDistribution.map((t) => t.count), backgroundColor: [c.amber, c.green], borderWidth: 0 }]
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: c.text } } } }
          });
        } else if (currentUser.role === 'HR_MANAGER' && data.charts) {
          makeChart('overview-dept-chart', {
            type: 'bar',
            data: {
              labels: data.charts.departmentHeadcount.map((d) => d.department),
              datasets: [{ label: 'Active Staff', data: data.charts.departmentHeadcount.map((d) => d.count), backgroundColor: c.teal, borderRadius: 6 }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: c.text } } },
              scales: { x: { ticks: { color: c.text }, grid: { display: false } }, y: { ticks: { color: c.text, stepSize: 1 }, grid: { color: c.grid } } }
            }
          });
          const lb = data.charts.leaveBreakdown;
          makeChart('overview-leave-chart', {
            type: 'doughnut',
            data: {
              labels: ['Pending', 'Approved', 'Rejected'],
              datasets: [{ data: [lb.pending_leaves, lb.approved_leaves, lb.rejected_leaves], backgroundColor: [c.amber, c.green, c.red], borderWidth: 0 }]
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: c.text } } } }
          });
        }
      } else if (state.section === 'profile') {
        const res = await API.apiFetch('/api/employees/me');
        els.content.innerHTML = R.renderProfile(res.employee);
      } else if (state.section === 'employees') {
        const qs = new URLSearchParams();
        if (state.empFilters.search) qs.set('search', state.empFilters.search);
        if (state.empFilters.departmentId) qs.set('departmentId', state.empFilters.departmentId);
        if (state.empFilters.status) qs.set('status', state.empFilters.status);
        const [empRes, deptRes] = await Promise.all([
          API.apiFetch(`/api/employees?${qs.toString()}`),
          API.apiFetch('/api/employees/departments')
        ]);
        state.employeesCache = empRes.employees || [];
        state.departments = deptRes.departments || [];
        els.content.innerHTML = R.renderEmployees(state.employeesCache, state.departments, state.empFilters);
      } else if (state.section === 'attendance') {
        const isMgr = currentUser.role !== 'EMPLOYEE';
        const [myData, teamData, emps] = await Promise.all([
          API.apiFetch('/api/attendance/me'),
          isMgr ? API.apiFetch('/api/attendance') : Promise.resolve(null),
          isMgr ? ensureEmployeesCatalog() : Promise.resolve([])
        ]);
        els.content.innerHTML = R.renderAttendance(myData, teamData, emps, currentUser);
      } else if (state.section === 'leaves') {
        const res = await API.apiFetch('/api/leaves');
        els.content.innerHTML = R.renderLeaves(res.leaves || [], currentUser);
      } else if (state.section === 'tasks') {
        const isMgr = currentUser.role !== 'EMPLOYEE';
        const [taskRes, updRes, emps] = await Promise.all([
          API.apiFetch('/api/tasks'),
          API.apiFetch('/api/tasks/daily-updates'),
          isMgr ? ensureEmployeesCatalog() : Promise.resolve([])
        ]);
        els.content.innerHTML = R.renderTasks(taskRes.tasks || [], updRes.updates || [], emps, currentUser);
      } else if (state.section === 'payroll') {
        const isMgr = currentUser.role !== 'EMPLOYEE';
        const [payRes, emps] = await Promise.all([
          API.apiFetch(isMgr ? '/api/payroll' : '/api/payroll/me'),
          isMgr ? ensureEmployeesCatalog() : Promise.resolve([])
        ]);
        els.content.innerHTML = R.renderPayroll(payRes.payrolls || [], emps, currentUser);
      } else if (state.section === 'business') {
        const [pnl, txRes, prodRes, custRes] = await Promise.all([
          API.apiFetch('/api/business/pnl'),
          API.apiFetch('/api/business/transactions'),
          API.apiFetch('/api/business/products'),
          API.apiFetch('/api/business/customers')
        ]);
        els.content.innerHTML = R.renderBusiness(pnl, txRes.transactions || [], prodRes.products || [], custRes.customers || []);
        const c = chartColors();
        makeChart('business-pnl-chart', {
          type: 'line',
          data: {
            labels: (pnl.monthly || []).map((m) => m.month),
            datasets: [
              { label: 'Income', data: (pnl.monthly || []).map((m) => m.income), borderColor: c.green, backgroundColor: 'transparent', tension: 0.25 },
              { label: 'Expense', data: (pnl.monthly || []).map((m) => m.expense), borderColor: c.red, backgroundColor: 'transparent', tension: 0.25 },
              { label: 'Net Profit', data: (pnl.monthly || []).map((m) => m.profit), borderColor: c.teal, backgroundColor: 'transparent', borderDash: [4, 4], tension: 0.25 }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: c.text } } },
            scales: { x: { ticks: { color: c.text }, grid: { display: false } }, y: { ticks: { color: c.text }, grid: { color: c.grid } } }
          }
        });
      } else if (state.section === 'analytics') {
        const insights = await API.apiFetch('/api/analytics/insights');
        els.content.innerHTML = R.renderAnalytics(insights);
        const c = chartColors();
        if (insights.monthlySeries && insights.monthlySeries.length > 0) {
          makeChart('ai-trend-chart', {
            type: 'line',
            data: {
              labels: insights.monthlySeries.map((m) => m.month),
              datasets: [
                { label: 'Revenue', data: insights.monthlySeries.map((m) => m.revenue), borderColor: c.teal, tension: 0.25 },
                { label: 'Expenses', data: insights.monthlySeries.map((m) => m.expenses), borderColor: c.navy, tension: 0.25 }
              ]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: c.text } } },
              scales: { x: { ticks: { color: c.text }, grid: { display: false } }, y: { ticks: { color: c.text }, grid: { color: c.grid } } }
            }
          });
        }
        if (insights.expenseByCategory && insights.expenseByCategory.length > 0) {
          makeChart('ai-expense-chart', {
            type: 'doughnut',
            data: {
              labels: insights.expenseByCategory.map((e) => e.category),
              datasets: [{ data: insights.expenseByCategory.map((e) => e.total), backgroundColor: [c.navy, c.teal, c.amber, c.green, c.red], borderWidth: 0 }]
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: c.text } } } }
          });
        }
      } else if (state.section === 'announcements') {
        const res = await API.apiFetch('/api/portal/announcements');
        els.content.innerHTML = R.renderAnnouncements(res.announcements || [], currentUser);
      } else if (state.section === 'meetings') {
        const res = await API.apiFetch('/api/portal/meetings');
        els.content.innerHTML = R.renderMeetings(res.meetings || [], currentUser);
      } else if (state.section === 'documents') {
        const res = await API.apiFetch('/api/portal/documents');
        state.docsCache = res.documents || [];
        els.content.innerHTML = R.renderDocuments(state.docsCache, currentUser);
      }
      refreshIcons();
    } catch (err) {
      els.content.innerHTML = `<div class="p18-card border-red-200 p-6 text-sm text-red-700 dark:border-red-900 dark:text-red-300">${R.esc(err.message)}</div>`;
    }
  }

  // Sidebar click delegation
  els.nav.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-nav-section]');
    if (btn) loadSection(btn.getAttribute('data-nav-section'));
  });

  // Notifications delegation
  els.notifList.addEventListener('click', async (e) => {
    const readBtn = e.target.closest('[data-action="read-notif"]');
    if (readBtn) {
      await API.apiFetch(`/api/notifications/${readBtn.getAttribute('data-id')}/read`, { method: 'PATCH' });
      await loadNotifications();
      return;
    }
    const openBtn = e.target.closest('[data-action="open-notif"]');
    if (openBtn) {
      const id = openBtn.getAttribute('data-id');
      const link = openBtn.getAttribute('data-link') || 'overview';
      await API.apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
      els.notifDrawer.classList.add('hidden');
      els.notifBtn.setAttribute('aria-expanded', 'false');
      await loadNotifications();
      loadSection(link);
    }
  });

  // Re-render active section charts cleanly on theme toggle
  window.addEventListener('p18:theme-changed', () => {
    if (['overview', 'business', 'analytics'].includes(state.section)) {
      loadSection(state.section);
    }
  });

  // Content click delegation for buttons & actions
  els.content.addEventListener('click', async (e) => {
    const jump = e.target.closest('[data-nav-jump]');
    if (jump) return loadSection(jump.getAttribute('data-nav-jump'));

    if (e.target.id === 'emp-filter-btn') {
      state.empFilters.search = document.getElementById('emp-search-input')?.value.trim() || '';
      state.empFilters.departmentId = document.getElementById('emp-dept-filter')?.value || '';
      state.empFilters.status = document.getElementById('emp-status-filter')?.value || '';
      return loadSection('employees');
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.getAttribute('data-action');
    const id = actionEl.getAttribute('data-id');

    try {
      if (action === 'check-in') {
        const mode = actionEl.getAttribute('data-mode') || 'PRESENT';
        const res = await API.apiFetch('/api/attendance/check-in', { method: 'POST', body: JSON.stringify({ mode }) });
        showToast(res.message);
        loadSection(state.section);
      } else if (action === 'check-out') {
        const res = await API.apiFetch('/api/attendance/check-out', { method: 'POST' });
        showToast(res.message);
        loadSection(state.section);
      } else if (action === 'review-leave') {
        const decision = actionEl.getAttribute('data-decision');
        const res = await API.apiFetch(`/api/leaves/${id}/review`, {
          method: 'PATCH',
          body: JSON.stringify({ status: decision, reviewNote: `${decision} via portal` })
        });
        showToast(res.message);
        await loadNotifications();
        loadSection('leaves');
      } else if (action === 'save-task-progress') {
        const status = document.querySelector(`[data-task-status="${id}"]`)?.value;
        const progressPercent = Number(document.querySelector(`[data-task-progress="${id}"]`)?.value);
        const dailyUpdateNote = document.querySelector(`[data-task-note="${id}"]`)?.value || '';
        const res = await API.apiFetch(`/api/tasks/${id}/progress`, {
          method: 'PATCH',
          body: JSON.stringify({ status, progressPercent, dailyUpdateNote })
        });
        showToast(res.message);
        loadSection('tasks');
      } else if (action === 'mark-paid') {
        const res = await API.apiFetch(`/api/payroll/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ paymentStatus: 'PAID' })
        });
        showToast(res.message);
        loadSection('payroll');
      } else if (action === 'download-payslip') {
        const ref = actionEl.getAttribute('data-ref') || `payslip-${id}`;
        const raw = await API.apiFetch(`/api/payroll/${id}/payslip?format=html`, { rawResponse: true });
        const blob = await raw.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${ref}.html`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast('Payslip downloaded.');
      } else if (action === 'update-stock') {
        const stockQty = Number(document.querySelector(`[data-stock-input="${id}"]`)?.value);
        const res = await API.apiFetch(`/api/business/products/${id}/stock`, {
          method: 'PATCH',
          body: JSON.stringify({ stockQty })
        });
        showToast(res.message);
        loadSection('business');
      } else if (action === 'view-doc') {
        const doc = state.docsCache.find((d) => String(d.id) === String(id));
        if (doc) {
          openModal(
            doc.title,
            `<p class="text-xs font-semibold text-p18-teal">${R.esc(doc.category)} | Access: ${R.esc(doc.access_role)}</p>
             <p class="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-line">${R.esc(doc.content_summary)}</p>`
          );
        }
      } else if (action === 'download-doc') {
        const title = (actionEl.getAttribute('data-title') || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const raw = await API.apiFetch(`/api/portal/documents/${id}/download`, { rawResponse: true });
        const blob = await raw.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('Document downloaded.');
      } else if (action === 'view-employee') {
        const res = await API.apiFetch(`/api/employees/${id}`);
        const emp = res.employee;
        openModal(
          `${emp.full_name} (${emp.employee_code})`,
          `<dl class="grid grid-cols-2 gap-3 text-sm">
            <div><dt class="text-xs text-p18-muted">Email</dt><dd>${R.esc(emp.email)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Role</dt><dd>${R.esc(emp.role)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Department</dt><dd>${R.esc(emp.department_name || '—')}</dd></div>
            <div><dt class="text-xs text-p18-muted">Title</dt><dd>${R.esc(emp.job_title)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Status</dt><dd>${R.esc(emp.status)}</dd></div>
            <div><dt class="text-xs text-p18-muted">Base Salary</dt><dd>${R.fmtMoney(emp.base_salary)}</dd></div>
          </dl>`
        );
      } else if (action === 'open-add-employee') {
        const deptOpts = state.departments.map((d) => `<option value="${d.id}">${R.esc(d.name)}</option>`).join('');
        openModal(
          'Add New Employee',
          `<form id="modal-add-employee-form" class="space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Full Name</label><input name="fullName" required class="p18-input" /></div>
              <div><label class="p18-label">Email</label><input name="email" type="email" required class="p18-input" /></div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Initial Password</label><input name="password" type="password" minlength="8" required class="p18-input" /></div>
              <div><label class="p18-label">Role</label><select name="role" class="p18-input"><option value="EMPLOYEE">EMPLOYEE</option><option value="HR_MANAGER">HR_MANAGER</option>${currentUser.role === 'ADMIN' ? '<option value="ADMIN">ADMIN</option>' : ''}</select></div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Job Title</label><input name="jobTitle" required class="p18-input" /></div>
              <div><label class="p18-label">Department</label><select name="departmentId" class="p18-input">${deptOpts}</select></div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Base Salary</label><input name="baseSalary" type="number" min="0" value="4500" required class="p18-input" /></div>
              <div><label class="p18-label">Location</label><input name="location" value="Remote" class="p18-input" /></div>
            </div>
            <button type="submit" class="p18-btn-primary w-full">Create Employee</button>
          </form>`
        );
      } else if (action === 'edit-employee') {
        const emp = state.employeesCache.find((x) => String(x.id) === String(id));
        if (!emp) return;
        const deptOpts = state.departments
          .map((d) => `<option value="${d.id}" ${String(d.id) === String(emp.department_id) ? 'selected' : ''}>${R.esc(d.name)}</option>`)
          .join('');
        openModal(
          `Edit ${emp.full_name}`,
          `<form id="modal-edit-employee-form" data-emp-id="${emp.id}" class="space-y-3">
            <div><label class="p18-label">Full Name</label><input name="fullName" value="${R.esc(emp.full_name)}" required class="p18-input" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Job Title</label><input name="jobTitle" value="${R.esc(emp.job_title)}" required class="p18-input" /></div>
              <div><label class="p18-label">Department</label><select name="departmentId" class="p18-input">${deptOpts}</select></div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">Base Salary</label><input name="baseSalary" type="number" min="0" value="${emp.base_salary}" required class="p18-input" /></div>
              <div><label class="p18-label">Location</label><input name="location" value="${R.esc(emp.location || '')}" class="p18-input" /></div>
            </div>
            <button type="submit" class="p18-btn-primary w-full">Save Changes</button>
          </form>`
        );
      } else if (action === 'toggle-emp-status') {
        const nextStatus = actionEl.getAttribute('data-next');
        const res = await API.apiFetch(`/api/employees/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus })
        });
        showToast(res.message);
        loadSection('employees');
      } else if (action === 'open-add-product') {
        openModal(
          'Add Product / Inventory SKU',
          `<form id="modal-add-product-form" class="space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <div><label class="p18-label">SKU</label><input name="sku" required placeholder="SKU-201" class="p18-input" /></div>
              <div><label class="p18-label">Category</label><input name="category" required placeholder="Hardware" class="p18-input" /></div>
            </div>
            <div><label class="p18-label">Product Name</label><input name="name" required class="p18-input" /></div>
            <div class="grid grid-cols-3 gap-3">
              <div><label class="p18-label">Unit Price</label><input name="unitPrice" type="number" step="0.01" min="0" required class="p18-input" /></div>
              <div><label class="p18-label">Stock Qty</label><input name="stockQty" type="number" min="0" required class="p18-input" /></div>
              <div><label class="p18-label">Reorder Min</label><input name="reorderLevel" type="number" min="0" value="10" required class="p18-input" /></div>
            </div>
            <button type="submit" class="p18-btn-primary w-full">Add Product</button>
          </form>`
        );
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Live slider label updates
  els.content.addEventListener('input', (e) => {
    const slider = e.target.closest('[data-task-progress]');
    if (slider) {
      const id = slider.getAttribute('data-task-progress');
      const lbl = document.querySelector(`[data-task-pct-label="${id}"]`);
      if (lbl) lbl.textContent = slider.value;
    }
  });

  // Form submissions inside dashboard content AND modal
  async function handleFormSubmit(e) {
    const form = e.target;
    if (!form || !form.id) return;
    e.preventDefault();
    const fd = new FormData(form);
    const body = Object.fromEntries(fd.entries());

    try {
      if (form.id === 'change-password-form') {
        const res = await API.apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
      } else if (form.id === 'manual-attendance-form') {
        const res = await API.apiFetch('/api/attendance', { method: 'POST', body: JSON.stringify(body) });
        showToast(res.message);
        loadSection('attendance');
      } else if (form.id === 'apply-leave-form') {
        const res = await API.apiFetch('/api/leaves', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('leaves');
      } else if (form.id === 'assign-task-form') {
        const res = await API.apiFetch('/api/tasks', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('tasks');
      } else if (form.id === 'daily-update-form') {
        const res = await API.apiFetch('/api/tasks/daily-updates', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('tasks');
      } else if (form.id === 'create-payroll-form') {
        const res = await API.apiFetch('/api/payroll', { method: 'POST', body: JSON.stringify(body) });
        showToast(res.message);
        loadSection('payroll');
      } else if (form.id === 'add-transaction-form') {
        const res = await API.apiFetch('/api/business/transactions', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('business');
      } else if (form.id === 'add-customer-form') {
        const res = await API.apiFetch('/api/business/customers', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('business');
      } else if (form.id === 'add-announcement-form') {
        const res = await API.apiFetch('/api/portal/announcements', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('announcements');
      } else if (form.id === 'add-meeting-form') {
        const res = await API.apiFetch('/api/portal/meetings', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('meetings');
      } else if (form.id === 'add-document-form') {
        const res = await API.apiFetch('/api/portal/documents', { method: 'POST', body: JSON.stringify(body) });
        form.reset();
        showToast(res.message);
        loadSection('documents');
      } else if (form.id === 'modal-add-employee-form') {
        const res = await API.apiFetch('/api/employees', { method: 'POST', body: JSON.stringify(body) });
        closeModal();
        showToast(res.message);
        loadSection('employees');
      } else if (form.id === 'modal-edit-employee-form') {
        const empId = form.getAttribute('data-emp-id');
        const res = await API.apiFetch(`/api/employees/${empId}`, { method: 'PATCH', body: JSON.stringify(body) });
        closeModal();
        showToast(res.message);
        loadSection('employees');
      } else if (form.id === 'modal-add-product-form') {
        const res = await API.apiFetch('/api/business/products', { method: 'POST', body: JSON.stringify(body) });
        closeModal();
        showToast(res.message);
        loadSection('business');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  els.content.addEventListener('submit', handleFormSubmit);
  els.modalBody.addEventListener('submit', handleFormSubmit);

  // Initial load
  await Promise.all([loadSection('overview'), loadNotifications()]);
});
