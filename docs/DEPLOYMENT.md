# P18 Deployment Guide (GitHub, Render, PostgreSQL & Vercel)

This document explains how to push P18 to GitHub and deploy the backend + PostgreSQL on **Render** and the frontend on **Vercel** without exposing credentials or secrets.

---

## 1. GitHub Repository Setup

> Ensure `.env` and `backend/data/` are ignored by `.gitignore` (already configured). Never commit real database URLs, passwords, or `JWT_SECRET` values.

1. Install Git if not already installed on your workstation (`https://git-scm.com/downloads`), then initialize and push:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Initial P18 Business & Employee Management System"
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO_NAME>.git
   git push -u origin main
   ```

---

## 2. Environment Variables Reference

| Variable | Where Used | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | Render Backend | Set to `production`. |
| `PORT` | Render Backend | Provided automatically by Render (default `4000` locally). |
| `DATABASE_URL` | Render Backend | Managed PostgreSQL connection string (`postgresql://user:pass@host/db?sslmode=require`). |
| `DATABASE_SSL` | Render Backend | Set to `true` for managed cloud PostgreSQL (Render, Neon, Supabase). |
| `JWT_SECRET` | Render Backend | Strong random 64+ character secret for signing session tokens. |
| `JWT_EXPIRES_IN` | Render Backend | Token lifetime (default `8h`). |
| `CORS_ORIGIN` | Render Backend | Exact Vercel frontend URL (e.g., `https://your-p18-site.vercel.app`). |
| `PUBLIC_SITE_URL` | Render Backend | Public frontend URL used for dynamic `sitemap.xml` / `robots.txt`. |
| `SEED_DEMO_DATA` | Render Backend | `true` to auto-seed `[DEMO]` evaluation data if database is empty; `false` for clean production. |
| `AI_API_KEY` | Render Backend | Optional. Leave empty to use the built-in Rule-Based Analytics Engine. |
| `BACKEND_API_URL` | Vercel Frontend | Public Render backend URL (e.g., `https://p18-bems-backend.onrender.com`), injected at build time by `scripts/inject-api-url.js`. |

---

## 3. Deploy Backend & PostgreSQL on Render

The repository includes a ready-to-use `render.yaml` Blueprint:

1. Log in to [Render](https://render.com) and click **New + -> Blueprint**.
2. Connect your GitHub repository containing `render.yaml`.
3. Render provisions:
   - **PostgreSQL Database** (`p18-bems-db`)
   - **Web Service** (`p18-bems-backend`, root directory `backend/`, start command `node server.js`, health check `/api/public/health`)
4. On startup, `backend/server.js` automatically runs `001_schema.sql` migrations and seeds `[DEMO]` accounts if `SEED_DEMO_DATA=true`.
5. After deployment succeeds, copy your Render backend URL (e.g., `https://p18-bems-backend.onrender.com`) and verify `GET /api/public/health` returns `{"status":"ok","database":"pg"}`.

---

## 4. Deploy Frontend on Vercel

The repository includes `vercel.json` at the root:

1. Log in to [Vercel](https://vercel.com) and click **Add New... -> Project**.
2. Import your GitHub repository.
3. Keep the root directory as `.` (Vercel reads `vercel.json` which runs `npm run build && node scripts/inject-api-url.js` and publishes `frontend/`).
4. Add the Environment Variable in Vercel Project Settings:
   - `BACKEND_API_URL` = `https://your-render-backend-url.onrender.com` (no trailing slash).
5. Click **Deploy**.
6. Once Vercel finishes and assigns your live domain (e.g., `https://p18-bems.vercel.app`), update `CORS_ORIGIN` and `PUBLIC_SITE_URL` on your Render backend to match that exact Vercel URL, and update the canonical base URLs in `frontend/sitemap.xml` and `frontend/robots.txt`.

---

## 5. Post-Deployment Verification Checklist

- [ ] Visit `/`, `/about`, `/features`, `/contact`, `/faq`, `/privacy-policy`, `/terms`, and verify `/nonexistent` renders custom `404.html`.
- [ ] Submit a test message on `/contact` and confirm it appears in the Admin Dashboard under Recent Public Contact Inquiries.
- [ ] Sign in as Admin, HR Manager, and Employee to confirm cross-origin JWT authentication and cookies work over HTTPS.
- [ ] Confirm `/dashboard` and `/login` return `X-Robots-Tag: noindex, nofollow`.
