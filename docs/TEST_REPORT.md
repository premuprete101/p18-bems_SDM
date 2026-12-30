# P18 Business & Employee Management System — Functional, Security, SEO & Cross-Browser Test Report

**Verified Date:** 2026-12-25  
**Test Environment:** Local Node.js (`v26.15.0`), Express.js, PostgreSQL (`@electric-sql/pglite` local PostgreSQL mode), Tailwind CSS (`v3.4.19`)  
**Browsers Tested:**
- **Google Chrome** `159.0.8154.113` (Playwright Chromium)
- **Microsoft Edge** `159.0.4402.78` (Playwright `msedge`)
- **Mozilla Firefox** `162.0.1` (Playwright `firefox`)

---

## 1. API & Security Test Suite (`tests/api.test.js`)

Command executed: `npm run test:api`  
Result: **9 / 9 PASSED**

| # | Test Case | Verified Outcome |
| :--- | :--- | :--- |
| 1 | Health & SEO endpoints (`/api/public/health`, `/robots.txt`, `/sitemap.xml`) | HTTP `200`, DB connectivity `"ok"`, `Disallow: /dashboard`, valid XML `<urlset>`. |
| 2 | Public contact inquiry validation & persistence (`POST /api/public/contact`) | Invalid payloads rejected (`400`); valid inquiry persisted to `contact_inquiries` (`201`). |
| 3 | Unauthenticated API protection | Protected routes (`/api/dashboard/overview`, `/api/employees`, `/api/business/pnl`) return `401`. |
| 4 | Bcrypt login & invalid password rejection | Wrong password returns `401`; valid Admin, HR Manager, and Employee credentials return JWT & user payload. |
| 5 | Server-side RBAC & private record isolation | Employee blocked (`403`) from `/api/employees`, `/api/business/pnl`, `/api/payroll`, `/api/analytics/insights`, other employees' IDs/payslips, and Admin-restricted documents; HR Manager blocked (`403`) from `/api/business/pnl` and creating Admin accounts. |
| 6 | Employee self-service APIs | Remote check-in (`201`), check-out (`200`), leave application (`201`), task progress update (`200`), and private HTML payslip download (`200`). |
| 7 | HR Manager workflows | Leave approval (`200`), employee creation (`201`), task assignment (`201`), employee deactivation (`200`), and login blocking (`403`) for deactivated users. |
| 8 | Admin business & rule-based AI intelligence | Income/expense ledger posting (`201`), P&L totals (`200`), inventory low-stock detection (`LOW_STOCK`), and `RULE_BASED_ANALYTICS_ENGINE` alerts & predictions. |
| 9 | Logout JWT revocation | `POST /api/auth/logout` revokes `jti` in `revoked_tokens`; subsequent `/api/auth/me` with the same token returns `401`. |

---

## 2. Browser E2E, SEO, Accessibility & Responsive Suite (`tests/e2e.test.js`)

Result across all three browsers:
- **Mozilla Firefox `162.0.1`**: **17 / 17 PASSED** (0 console errors, 0 page errors, 0 5xx responses)
- **Microsoft Edge `159.0.4402.78`**: **17 / 17 PASSED** (0 console errors, 0 page errors, 0 5xx responses)
- **Google Chrome `159.0.8154.113`**: **17 / 17 PASSED** (0 console errors, 0 page errors, 0 5xx responses)

| Category | Checks Verified |
| :--- | :--- |
| **Public Pages** | `/`, `/about`, `/features`, `/contact`, `/faq`, `/privacy-policy`, `/terms` all return HTTP `200`; `/non-existent-route-xyz` returns custom `404.html` with HTTP `404`. |
| **SEO Metadata** | Unique `<title>`, `<meta name="description">`, single `<h1>`, valid `<img>` loading with non-empty `alt` text, `noindex, nofollow` on `/login` and `/dashboard`, `robots.txt`, and `sitemap.xml`. |
| **Responsive Viewports** | Zero horizontal overflow (`scrollWidth <= clientWidth`) verified on public homepage at `375px`, `430px`, `768px`, `1366px`, and `1920px`, and on the authenticated dashboard at `375px` and `430px`. Mobile hamburger drawer tested at `375px`. |
| **Accessibility** | Skip-to-content links present, `<label>` associations verified, keyboard focus & `Escape` drawer dismissal tested, light/dark theme toggle verified. |
| **Interactive Public UI** | FAQ live keyword search & accordion toggle, Contact form submission with live reference ID confirmation. |
| **Admin Portal** | Demo sign-in, KPI & Chart.js rendering, employee creation modal, Business & P&L charts, Rule-Based AI Intelligence module. |
| **HR Manager Portal** | Role-scoped navigation (no Admin Business link), department/leave charts, pending leave request approval. |
| **Employee Portal** | Role-scoped navigation, remote check-in, private payslip file download, daily work update submission. |

---

## 3. Defects Discovered & Fixed During Testing

1. **Dynamic Same-Origin CORS Handling (`backend/server.js`)**: When testing on non-default ports (e.g., `127.0.0.1:54357`), browser `POST` requests send an `Origin` header matching the server host, which was rejected when `CORS_ORIGIN` defaulted to port `4000`. Updated `cors()` to dynamically allow verified same-origin requests (`origin === protocol://host`) while strictly restricting external origins (`403`).
2. **Mobile Dashboard Horizontal Overflow at `375px` (`frontend/assets/css/input.css`, `frontend/dashboard.html`)**: CSS Grid children containing wide tables could expand past `375px`. Added `min-w-0` to `.p18-card`, `#dashboard-main`, and `#dashboard-content` so data tables scroll inside their card wrappers with zero page overflow.
3. **Hero Notice Flex Wrap & Currency Locale (`frontend/index.html`, `frontend/assets/js/dashboard-renderers.js`)**: Wrapped hero demo notice text in a `<span>` for clean wrapping and locked `fmtMoney` to `'en-US'` formatting to match the `$` currency prefix consistently.

---

## 4. Captured Screenshots (`docs/screenshots/`)

- [01-home-mobile.png](screenshots/01-home-mobile.png) — Public Homepage at `375x812` mobile viewport
- [02-home-desktop.png](screenshots/02-home-desktop.png) — Public Homepage at `1366x768` desktop viewport
- [03-login-page.png](screenshots/03-login-page.png) — Portal Login with clearly labeled Demo Accounts
- [04-admin-overview.png](screenshots/04-admin-overview.png) — Admin Dashboard KPIs and Chart.js visualizations
- [05-admin-ai-intelligence.png](screenshots/05-admin-ai-intelligence.png) — Rule-Based AI Business Intelligence module
- [06-hr-overview.png](screenshots/06-hr-overview.png) — HR Manager Dashboard overview
- [07-employee-overview.png](screenshots/07-employee-overview.png) — Employee Self-Service Portal overview
