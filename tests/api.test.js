const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

process.env.NODE_ENV = 'test';
process.env.PGLITE_DATA_DIR = path.join(os.tmpdir(), 'p18_bems_test_api');
process.env.SEED_DEMO_DATA = 'true';

// Reset test DB dir cleanly for deterministic test runs
fs.rmSync(process.env.PGLITE_DATA_DIR, { recursive: true, force: true });

const db = require('../backend/config/db');
const { app, bootstrap } = require('../backend/server');
const { seedDemoData } = require('../backend/seeds/demoSeed');

async function reqJson(baseUrl, routePath, { method = 'GET', token = '', body = null } = {}) {
  const headers = {};
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, json, text };
}

async function runTests() {
  await bootstrap();
  await seedDemoData({ force: true });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[API Test] Running against ${baseUrl}`);

  const results = [];
  async function test(name, fn) {
    try {
      await fn();
      results.push({ name, status: 'PASS' });
      console.log(`  PASS: ${name}`);
    } catch (err) {
      results.push({ name, status: 'FAIL', error: err.message });
      console.error(`  FAIL: ${name} -> ${err.message}`);
      throw err;
    }
  }

  let adminToken = '';
  let hrToken = '';
  let empToken = '';
  let empUser = null;
  let createdEmpId = null;
  let createdLeaveId = null;
  let createdTaskId = null;

  try {
    await test('Public health & SEO endpoints return 200', async () => {
      const h = await reqJson(baseUrl, '/api/public/health');
      assert.equal(h.status, 200);
      assert.equal(h.json.status, 'ok');

      const robots = await reqJson(baseUrl, '/robots.txt');
      assert.equal(robots.status, 200);
      assert.match(robots.text, /Disallow: \/dashboard/);

      const sitemap = await reqJson(baseUrl, '/sitemap.xml');
      assert.equal(sitemap.status, 200);
      assert.match(sitemap.text, /<urlset/);
    });

    await test('Public contact form rejects invalid input & persists valid inquiry', async () => {
      const bad = await reqJson(baseUrl, '/api/public/contact', {
        method: 'POST',
        body: { fullName: 'A', email: 'not-email', subject: 'Hi', message: 'short' }
      });
      assert.equal(bad.status, 400);

      const good = await reqJson(baseUrl, '/api/public/contact', {
        method: 'POST',
        body: {
          fullName: 'Test Evaluator',
          email: 'evaluator@p18-test.local',
          company: 'QA Lab',
          subject: 'Automated API Check',
          message: 'Verifying public contact inquiry persistence in PostgreSQL.'
        }
      });
      assert.equal(good.status, 201);
      assert.ok(good.json.inquiryId > 0);
    });

    await test('Protected endpoints reject unauthenticated requests (401)', async () => {
      const r1 = await reqJson(baseUrl, '/api/dashboard/overview');
      const r2 = await reqJson(baseUrl, '/api/employees');
      const r3 = await reqJson(baseUrl, '/api/business/pnl');
      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      assert.equal(r3.status, 401);
    });

    await test('Authentication verifies bcrypt passwords & rejects wrong credentials', async () => {
      const bad = await reqJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@p18-demo.local', password: 'WrongPassword123' }
      });
      assert.equal(bad.status, 401);

      const a = await reqJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@p18-demo.local', password: 'P18Admin!2026' }
      });
      assert.equal(a.status, 200);
      adminToken = a.json.token;

      const h = await reqJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'hr@p18-demo.local', password: 'P18Hr!2026' }
      });
      assert.equal(h.status, 200);
      hrToken = h.json.token;

      const e = await reqJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'employee@p18-demo.local', password: 'P18Emp!2026' }
      });
      assert.equal(e.status, 200);
      empToken = e.json.token;
      empUser = e.json.user;
    });

    await test('RBAC prevents Employee from accessing Admin, HR, or other employee private records (403)', async () => {
      assert.equal((await reqJson(baseUrl, '/api/employees', { token: empToken })).status, 403);
      assert.equal((await reqJson(baseUrl, '/api/business/pnl', { token: empToken })).status, 403);
      assert.equal((await reqJson(baseUrl, '/api/business/pnl', { token: hrToken })).status, 403);
      assert.equal((await reqJson(baseUrl, '/api/payroll', { token: empToken })).status, 403);
      assert.equal((await reqJson(baseUrl, '/api/analytics/insights', { token: empToken })).status, 403);

      // Employee accessing another employee's ID (employee 1 is admin, employee 3 is Rohan)
      const otherEmp = await reqJson(baseUrl, '/api/employees/1', { token: empToken });
      assert.equal(otherEmp.status, 403);

      // Employee accessing another employee's payslip (id 1 belongs to P18-001 admin)
      const otherPay = await reqJson(baseUrl, '/api/payroll/1/payslip', { token: empToken });
      assert.equal(otherPay.status, 403);

      // Employee accessing Admin-only document (id 4 has access_role='ADMIN')
      const adminDoc = await reqJson(baseUrl, '/api/portal/documents/4/download', { token: empToken });
      assert.equal(adminDoc.status, 403);
    });

    await test('Employee self-service workflows: check-in, check-out, leave apply, task update, payslip download', async () => {
      const ci = await reqJson(baseUrl, '/api/attendance/check-in', {
        method: 'POST',
        token: empToken,
        body: { mode: 'REMOTE' }
      });
      assert.equal(ci.status, 201);

      const co = await reqJson(baseUrl, '/api/attendance/check-out', {
        method: 'POST',
        token: empToken
      });
      assert.equal(co.status, 200);

      const lv = await reqJson(baseUrl, '/api/leaves', {
        method: 'POST',
        token: empToken,
        body: { leaveType: 'CASUAL', startDate: '2027-01-10', endDate: '2027-01-11', reason: 'API test leave request' }
      });
      assert.equal(lv.status, 201);
      createdLeaveId = lv.json.leave.id;

      const myTasks = await reqJson(baseUrl, '/api/tasks', { token: empToken });
      assert.equal(myTasks.status, 200);
      assert.ok(myTasks.json.tasks.length > 0);
      const tId = myTasks.json.tasks[0].id;

      const updTask = await reqJson(baseUrl, `/api/tasks/${tId}/progress`, {
        method: 'PATCH',
        token: empToken,
        body: { status: 'IN_PROGRESS', progressPercent: 80, dailyUpdateNote: 'Updated by automated API test' }
      });
      assert.equal(updTask.status, 200);

      const myPay = await reqJson(baseUrl, '/api/payroll/me', { token: empToken });
      assert.equal(myPay.status, 200);
      assert.ok(myPay.json.payrolls.length > 0);

      const slip = await reqJson(baseUrl, `/api/payroll/${myPay.json.payrolls[0].id}/payslip?format=html`, { token: empToken });
      assert.equal(slip.status, 200);
      assert.match(slip.text, /P18 — Payslip Statement/);
    });

    await test('HR Manager workflows: approve leave, create/edit employee, assign task, deactivate employee', async () => {
      const hrApprove = await reqJson(baseUrl, `/api/leaves/${createdLeaveId}/review`, {
        method: 'PATCH',
        token: hrToken,
        body: { status: 'APPROVED', reviewNote: 'Approved in API test' }
      });
      assert.equal(hrApprove.status, 200);

      // HR cannot create ADMIN user
      const hrCreateAdmin = await reqJson(baseUrl, '/api/employees', {
        method: 'POST',
        token: hrToken,
        body: { fullName: 'Blocked Admin', email: 'blocked@p18-test.local', password: 'Password123', role: 'ADMIN', jobTitle: 'Exec' }
      });
      assert.equal(hrCreateAdmin.status, 403);

      // HR creates EMPLOYEE user
      const empCreate = await reqJson(baseUrl, '/api/employees', {
        method: 'POST',
        token: hrToken,
        body: {
          fullName: 'QA New Hire',
          email: 'qa.hire@p18-test.local',
          password: 'Password123!',
          role: 'EMPLOYEE',
          jobTitle: 'QA Engineer',
          baseSalary: 4800
        }
      });
      assert.equal(empCreate.status, 201);
      createdEmpId = empCreate.json.employee.id;

      const assign = await reqJson(baseUrl, '/api/tasks', {
        method: 'POST',
        token: hrToken,
        body: {
          title: 'QA Onboarding Checklist',
          description: 'Complete workstation setup',
          assignedTo: createdEmpId,
          priority: 'HIGH',
          dueDate: '2027-01-15'
        }
      });
      assert.equal(assign.status, 201);
      createdTaskId = assign.json.task.id;

      const deact = await reqJson(baseUrl, `/api/employees/${createdEmpId}/status`, {
        method: 'PATCH',
        token: hrToken,
        body: { status: 'INACTIVE' }
      });
      assert.equal(deact.status, 200);

      // Deactivated user cannot log in
      const blockedLogin = await reqJson(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'qa.hire@p18-test.local', password: 'Password123!' }
      });
      assert.equal(blockedLogin.status, 403);
    });

    await test('Admin workflows: business P&L, products/inventory, transactions, rule-based analytics', async () => {
      const tx = await reqJson(baseUrl, '/api/business/transactions', {
        method: 'POST',
        token: adminToken,
        body: { txType: 'INCOME', category: 'QA Test', title: 'Test Revenue Entry', amount: 1500, txDate: '2026-12-20' }
      });
      assert.equal(tx.status, 201);

      const pnl = await reqJson(baseUrl, '/api/business/pnl', { token: adminToken });
      assert.equal(pnl.status, 200);
      assert.ok(pnl.json.summary.totalIncome > 0);

      const prod = await reqJson(baseUrl, '/api/business/products', {
        method: 'POST',
        token: adminToken,
        body: { sku: 'TEST-SKU-99', name: 'QA Test Unit', category: 'Hardware', unitPrice: 99, stockQty: 4, reorderLevel: 10 }
      });
      assert.equal(prod.status, 201);
      assert.equal(prod.json.product.status, 'LOW_STOCK');

      const ai = await reqJson(baseUrl, '/api/analytics/insights', { token: adminToken });
      assert.equal(ai.status, 200);
      assert.equal(ai.json.engine, 'RULE_BASED_ANALYTICS_ENGINE');
      assert.ok(ai.json.inventoryPredictions.some((p) => p.sku === 'TEST-SKU-99' && p.riskLevel === 'LOW_STOCK_WARNING'));
    });

    await test('Logout revokes JWT token so subsequent calls return 401', async () => {
      const lo = await reqJson(baseUrl, '/api/auth/logout', { method: 'POST', token: empToken });
      assert.equal(lo.status, 200);

      const after = await reqJson(baseUrl, '/api/auth/me', { token: empToken });
      assert.equal(after.status, 401);
    });

    console.log(`\nALL ${results.length} API & SECURITY TESTS PASSED.`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await db.closeDb();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
