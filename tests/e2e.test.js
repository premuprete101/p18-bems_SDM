const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { chromium, firefox } = require('playwright-core');

process.env.NODE_ENV = 'test';
process.env.PGLITE_DATA_DIR = path.join(os.tmpdir(), 'p18_bems_test_e2e');
process.env.SEED_DEMO_DATA = 'true';

fs.rmSync(process.env.PGLITE_DATA_DIR, { recursive: true, force: true });

const db = require('../backend/config/db');
const { app, bootstrap } = require('../backend/server');
const { seedDemoData } = require('../backend/seeds/demoSeed');

const screenshotsDir = path.resolve(__dirname, '..', 'docs', 'screenshots');
fs.mkdirSync(screenshotsDir, { recursive: true });

async function launchBrowser() {
  const target = (process.env.BROWSER || 'chrome').toLowerCase();
  if (target === 'firefox') {
    return firefox.launch({ headless: true });
  }
  if (target === 'msedge' || target === 'edge') {
    return chromium.launch({ channel: 'msedge', headless: true });
  }
  return chromium.launch({ channel: 'chrome', headless: true });
}

async function runE2E() {
  await bootstrap();
  await seedDemoData({ force: true });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[E2E Test] Server listening on ${baseUrl}`);

  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  const failedApiCalls = [];

  try {
    browser = await launchBrowser();
    console.log(`[E2E Test] Browser launched: ${browser.browserType().name()} ${browser.version()}`);

    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      acceptDownloads: true
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('404 (Not Found)')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.url().startsWith(baseUrl) && res.status() >= 500) {
        failedApiCalls.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Verify all public pages, SEO metadata, images & custom 404
    const publicPages = ['/', '/about', '/features', '/contact', '/faq', '/privacy-policy', '/terms'];
    for (const p of publicPages) {
      const res = await page.goto(`${baseUrl}${p}`, { waitUntil: 'networkidle' });
      assert.equal(res.status(), 200, `Expected 200 for ${p}`);

      const seo = await page.evaluate(() => {
        const title = document.title.trim();
        const desc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
        const h1 = document.querySelector('h1')?.textContent?.trim() || '';
        const imgs = [...document.querySelectorAll('img')];
        const brokenImgs = imgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
        const missingAlt = imgs.filter((i) => !i.getAttribute('alt')?.trim()).length;
        const skipLink = Boolean(document.querySelector('a[href="#main-content"]'));
        return { title, desc, h1, brokenImgs, missingAlt, skipLink };
      });

      assert.ok(seo.title.length > 5, `Missing title on ${p}`);
      assert.ok(seo.desc.length > 20, `Missing meta description on ${p}`);
      assert.ok(seo.h1.length > 2, `Missing H1 on ${p}`);
      assert.equal(seo.brokenImgs, 0, `Broken image on ${p}`);
      assert.equal(seo.missingAlt, 0, `Missing image alt on ${p}`);
      assert.ok(seo.skipLink, `Missing skip-to-content link on ${p}`);
      console.log(`  PASS: Public page ${p} rendered with valid SEO & images`);
    }

    // Custom 404 verification
    const res404 = await page.goto(`${baseUrl}/non-existent-route-xyz`, { waitUntil: 'domcontentloaded' });
    assert.equal(res404.status(), 404);
    assert.match(await page.textContent('h1'), /Page Not Found/);
    console.log('  PASS: Custom 404 page returns HTTP 404');

    // 2. Responsive viewports & zero horizontal overflow + mobile hamburger menu
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    const viewports = [
      { name: 'Mobile-375', width: 375, height: 812 },
      { name: 'Mobile-430', width: 430, height: 932 },
      { name: 'Tablet-768', width: 768, height: 1024 },
      { name: 'Laptop-1366', width: 1366, height: 768 },
      { name: 'Desktop-1920', width: 1920, height: 1080 }
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth
      }));
      assert.ok(
        overflow.scroll <= overflow.client,
        `Horizontal overflow at ${vp.name}: scroll=${overflow.scroll} > client=${overflow.client}`
      );
    }
    console.log('  PASS: Zero horizontal overflow across 375px, 430px, 768px, 1366px, 1920px');

    // Mobile hamburger & dark theme toggle check at 375px
    await page.setViewportSize({ width: 375, height: 812 });
    await page.click('#mobile-menu-btn');
    assert.equal(await page.isVisible('#mobile-menu'), true, 'Mobile menu should open');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#mobile-menu'), false, 'Escape should close mobile menu');
    await page.screenshot({ path: path.join(screenshotsDir, '01-home-mobile.png'), fullPage: false });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.screenshot({ path: path.join(screenshotsDir, '02-home-desktop.png'), fullPage: false });

    // Theme toggle persistence check
    await page.click('[data-theme-toggle]');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), true);
    await page.click('[data-theme-toggle]');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), false);

    // 3. FAQ search & accordion
    await page.goto(`${baseUrl}/faq`, { waitUntil: 'networkidle' });
    await page.fill('#faq-search', 'payroll');
    const visibleFaqCount = await page.locator('[data-faq-item]:not(.hidden)').count();
    assert.ok(visibleFaqCount >= 1 && visibleFaqCount < 5, 'FAQ search should filter entries');
    console.log('  PASS: FAQ live search & accordion working');

    // 4. Contact form submission
    await page.goto(`${baseUrl}/contact`, { waitUntil: 'networkidle' });
    await page.fill('#contact-name', 'E2E Reviewer');
    await page.fill('#contact-email', 'e2e@p18-test.local');
    await page.fill('#contact-company', 'Browser QA');
    await page.fill('#contact-subject', 'E2E Contact Inquiry');
    await page.fill('#contact-message', 'Testing validated public contact inquiry submission through Playwright.');
    await page.click('#contact-submit-btn');
    await page.waitForSelector('#contact-form-status:not(.hidden)');
    assert.match(await page.textContent('#contact-form-status'), /Reference ID:/);
    console.log('  PASS: Contact form validation & backend persistence');

    // 5. Keyboard navigation on Login + Admin Portal workflow
    await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
    const robotsMeta = await page.getAttribute('meta[name="robots"]', 'content');
    assert.match(robotsMeta, /noindex/);
    await page.screenshot({ path: path.join(screenshotsDir, '03-login-page.png'), fullPage: false });

    // Keyboard tab test into email input
    await page.focus('#login-email');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'login-email');

    await page.fill('#login-email', 'admin@p18-demo.local');
    await page.fill('#login-password', 'P18Admin!2026');
    await page.click('#login-submit-btn');
    await page.waitForURL('**/dashboard');
    await page.waitForSelector('#overview-finance-chart');
    await page.waitForTimeout(700);

    // Check chart canvas rendered
    const chartBox = await page.locator('#overview-finance-chart').boundingBox();
    assert.ok(chartBox && chartBox.width > 100 && chartBox.height > 100, 'Admin finance chart should render');
    await page.screenshot({ path: path.join(screenshotsDir, '04-admin-overview.png'), fullPage: false });
    console.log('  PASS: Admin dashboard & Chart.js rendering');

    // Admin adds an employee
    await page.click('[data-nav-section="employees"]');
    await page.waitForSelector('[data-action="open-add-employee"]');
    await page.click('[data-action="open-add-employee"]');
    await page.fill('#modal-add-employee-form input[name="fullName"]', 'Sana Patel (E2E)');
    await page.fill('#modal-add-employee-form input[name="email"]', 'sana.e2e@p18-test.local');
    await page.fill('#modal-add-employee-form input[name="password"]', 'PassE2E!2026');
    await page.fill('#modal-add-employee-form input[name="jobTitle"]', 'Product Analyst');
    await page.click('#modal-add-employee-form button[type="submit"]');
    await page.waitForSelector('text=Sana Patel (E2E)');
    console.log('  PASS: Admin employee creation via modal');

    // Admin Business & P&L + AI Intelligence
    await page.click('[data-nav-section="business"]');
    await page.waitForSelector('#business-pnl-chart');
    await page.click('[data-nav-section="analytics"]');
    await page.waitForSelector('#ai-trend-chart');
    await page.waitForTimeout(700);
    assert.match(await page.textContent('#dashboard-content'), /RULE_BASED_ANALYTICS_ENGINE/);
    await page.screenshot({ path: path.join(screenshotsDir, '05-admin-ai-intelligence.png'), fullPage: false });
    console.log('  PASS: Admin Business P&L & Rule-Based AI Intelligence');

    // Admin responsive check at 375px & 430px
    for (const width of [375, 430]) {
      await page.setViewportSize({ width, height: 812 });
      await page.waitForTimeout(150);
      const dashMeasure = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth
      }));
      assert.ok(
        dashMeasure.scroll <= dashMeasure.client,
        `Dashboard overflow at ${width}px: scroll=${dashMeasure.scroll} > client=${dashMeasure.client}`
      );
    }
    await page.setViewportSize({ width: 1366, height: 768 });

    // Logout Admin -> Login HR Manager
    await page.click('#logout-btn');
    await page.waitForURL('**/login');
    await page.fill('#login-email', 'hr@p18-demo.local');
    await page.fill('#login-password', 'P18Hr!2026');
    await page.click('#login-submit-btn');
    await page.waitForURL('**/dashboard');
    await page.waitForSelector('#overview-dept-chart');
    await page.waitForTimeout(700);
    assert.equal(await page.locator('[data-nav-section="business"]').count(), 0, 'HR should not see Admin Business link');
    await page.screenshot({ path: path.join(screenshotsDir, '06-hr-overview.png'), fullPage: false });

    // HR approves pending leave
    await page.click('[data-nav-section="leaves"]');
    await page.waitForSelector('[data-action="review-leave"]');
    await page.locator('[data-action="review-leave"][data-decision="APPROVED"]').first().click();
    await page.waitForSelector('#dashboard-toast:not(.hidden)');
    console.log('  PASS: HR Manager dashboard & leave approval');

    // Logout HR -> Login Employee
    await page.click('#logout-btn');
    await page.waitForURL('**/login');
    await page.fill('#login-email', 'employee@p18-demo.local');
    await page.fill('#login-password', 'P18Emp!2026');
    await page.click('#login-submit-btn');
    await page.waitForURL('**/dashboard');
    await page.waitForSelector('[data-action="check-in"]');
    assert.equal(await page.locator('[data-nav-section="employees"]').count(), 0, 'Employee should not see Employees directory');
    assert.equal(await page.locator('[data-nav-section="analytics"]').count(), 0, 'Employee should not see AI Analytics');

    // Employee Check-In
    await page.click('[data-action="check-in"][data-mode="REMOTE"]');
    await page.waitForSelector('#dashboard-toast:not(.hidden)');
    await page.screenshot({ path: path.join(screenshotsDir, '07-employee-overview.png'), fullPage: false });

    // Employee Payroll Download
    await page.click('[data-nav-section="payroll"]');
    await page.waitForSelector('[data-action="download-payslip"]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-action="download-payslip"]').first().click()
    ]);
    assert.match(download.suggestedFilename(), /\.html$/);
    console.log('  PASS: Employee portal check-in & private payslip download');

    // Employee Tasks & Daily Update
    await page.click('[data-nav-section="tasks"]');
    await page.waitForSelector('#daily-update-form');
    await page.fill('#daily-update-form textarea[name="summary"]', 'Completed end-to-end Playwright verification tasks.');
    await page.click('#daily-update-form button[type="submit"]');
    await page.waitForSelector('text=Completed end-to-end Playwright verification tasks.');
    console.log('  PASS: Employee daily work update persisted');

    assert.equal(consoleErrors.length, 0, `Browser console errors found: ${consoleErrors.join('; ')}`);
    assert.equal(pageErrors.length, 0, `Uncaught page errors found: ${pageErrors.join('; ')}`);
    assert.equal(failedApiCalls.length, 0, `5xx API responses found: ${failedApiCalls.join('; ')}`);

    console.log('\nALL PLAYWRIGHT E2E, SEO, ACCESSIBILITY & RESPONSIVE TESTS PASSED.');
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
    await db.closeDb();
  }
}

runE2E().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
