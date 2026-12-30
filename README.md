# P18 Business & Employee Management System

**Tagline:** *Manage Smarter. Grow Together.*  
**Type:** Full-Stack Role-Based Business & Employee Management SaaS Web Application

---

## Overview

P18 is a unified web platform featuring a public SEO-optimized brand website and three role-scoped internal portals:

1. **Public Brand Website** (`/`, `/about`, `/features`, `/contact`, `/faq`, `/privacy-policy`, `/terms`, plus custom `404.html`, `robots.txt`, and `sitemap.xml`).
2. **Admin Dashboard** — Complete operational visibility: KPIs, employee management, attendance, leave reviews, task assignment, payroll, customer & product inventory management, income/expense ledger, Profit & Loss reporting, notifications, and rule-based AI business intelligence.
3. **HR Manager Dashboard** — Workforce operations: employee CRUD & filtering, daily attendance & 30-day summaries, leave approval/rejection, task assignment, payroll management, announcements, meetings, documents, and workforce intelligence.
4. **Employee Dashboard** — Strict personal self-service: personal profile, office/remote check-in & check-out, working hours, assigned task progress & daily work updates, leave applications & status tracking, private salary & downloadable payslips, announcements, meeting schedules, and authorized documents.

> **Demo Data Disclosure:** Pre-seeded sample employees, transactions, inventory items, and payslips are clearly labeled **`[DEMO]`** for evaluation. Do not treat demo records as real company history or financial results.

---

## Technology Stack

- **Frontend:** HTML5, Tailwind CSS, Vanilla JavaScript, Lucide Icons, Chart.js
- **Backend:** Node.js, Express.js, Helmet, CORS, Compression
- **Database:** PostgreSQL (`pg` driver for managed PostgreSQL in production; embedded `@electric-sql/pglite` fallback locally when `DATABASE_URL` is unset)
- **Authentication & Security:** bcrypt password hashing (`bcryptjs`), signed JWT sessions (`jsonwebtoken`), server-side token revocation on logout (`revoked_tokens`), rate limiting, and strict server-side RBAC on every API route.

---

## Project Structure

```text
├── backend/
│   ├── config/
│   │   ├── db.js                  # Dual PostgreSQL driver (pg + local PGlite)
│   │   └── env.js                 # Environment configuration & prod safety checks
│   ├── middleware/
│   │   ├── auth.js                # JWT verification, token revocation, RBAC guards
│   │   ├── errorHandler.js        # Standardized JSON & PG error handling
│   │   ├── rateLimit.js           # Login & contact endpoint rate limiter
│   │   └── validate.js            # Input sanitization & validators
│   ├── migrations/
│   │   ├── 001_schema.sql         # 14 core tables + supporting tables & indexes
│   │   └── runner.js              # Idempotent SQL migration runner
│   ├── routes/                    # Modular Express routers (auth, public, dashboard, etc.)
│   ├── seeds/
│   │   ├── demoSeed.js            # [DEMO] dataset seeder
│   │   └── runSeed.js
│   ├── services/
│   │   ├── analyticsService.js    # Rule-based Business Intelligence engine
│   │   └── notificationService.js # Role-linked in-app notifications
│   ├── package.json
│   └── server.js                  # Express app, security headers, SEO & static routes
├── frontend/
│   ├── assets/
│   │   ├── css/                   # Tailwind input.css & compiled styles.css
│   │   ├── images/                # Geometric P18 SVG logo & Open Graph cover
│   │   ├── js/                    # Modular vanilla JS (config, theme, api, auth, dashboard)
│   │   └── vendor/                # Bundled lucide.min.js & chart.umd.js
│   ├── index.html, about.html, features.html, contact.html, faq.html
│   ├── privacy-policy.html, terms.html, login.html, dashboard.html, 404.html
│   ├── robots.txt, sitemap.xml, vercel.json
├── docs/
│   ├── DEPLOYMENT.md              # GitHub, Render, PostgreSQL & Vercel setup guide
│   ├── TEST_REPORT.md             # Functional, security, accessibility & browser test report
│   └── screenshots/               # Automated UI verification screenshots
├── scripts/
│   ├── copy-vendor.js
│   └── inject-api-url.js          # Build-time API URL injection for Vercel split deploy
├── tests/
│   ├── api.test.js                # Automated API, CRUD & RBAC security test suite
│   └── e2e.test.js                # Automated Playwright E2E, SEO & responsiveness suite
├── .env.example
├── render.yaml
├── vercel.json
└── package.json
```

---

## Local Development Setup

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment
Copy `.env.example` to `.env`:
- Leave `DATABASE_URL` empty to run immediately using embedded local PostgreSQL (`%LOCALAPPDATA%\p18-bems\pgdata` on Windows or `~/.p18-bems/pgdata`), **or** set `DATABASE_URL=postgresql://...` to point to a local/managed PostgreSQL instance.

### 3. Build Frontend Assets, Migrate & Seed
```bash
npm run build
npm run migrate
npm run seed
```

### 4. Start the Application
```bash
npm start
```
Open `http://localhost:4000` in your browser.

---

## Demo Login Accounts

| Role | Email | Password | Portal Scope |
| :--- | :--- | :--- | :--- |
| **ADMIN** | `admin@p18-demo.local` | `P18Admin!2026` | Full business, HR, finance, inventory, payroll & AI insights |
| **HR_MANAGER** | `hr@p18-demo.local` | `P18Hr!2026` | Employees, attendance, leave approvals, tasks, payroll & HR analytics |
| **EMPLOYEE** | `employee@p18-demo.local` | `P18Emp!2026` | Self-service profile, check-in/out, tasks, leaves, own payslips & docs |

---

## Running Automated Tests

```bash
# Run API, Database CRUD, and Security/RBAC tests
npm run test:api

# Run Playwright Browser E2E, SEO, Accessibility & Responsive tests
npm run test:e2e
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for GitHub, Render, PostgreSQL, and Vercel deployment instructions, and [docs/TEST_REPORT.md](docs/TEST_REPORT.md) for the verified test results.
