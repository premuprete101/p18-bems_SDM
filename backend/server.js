const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');

const env = require('./config/env');
const db = require('./config/db');
const { runMigrations } = require('./migrations/runner');
const { seedDemoData } = require('./seeds/demoSeed');
const { apiNotFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const publicRoutes = require('./routes/publicRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const leaveRoutes = require('./routes/leaveRoutes');
const taskRoutes = require('./routes/taskRoutes');
const payrollRoutes = require('./routes/payrollRoutes');
const businessRoutes = require('./routes/businessRoutes');
const portalRoutes = require('./routes/portalRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", ...env.corsOrigins],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const host = req.get('host');
    const sameOrigin = origin && host && (origin === `${req.protocol}://${host}` || origin === `https://${host}` || origin === `http://${host}`);

    if (!origin || sameOrigin || env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) {
      return callback(null, { origin: true, credentials: true });
    }
    const err = new Error('Origin not allowed by CORS');
    err.statusCode = 403;
    return callback(err);
  })
);

app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// API Routes
app.use('/api', require('./middleware/tenant'));
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/business', businessRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/notifications', notificationRoutes);

app.use('/api', apiNotFoundHandler);

// Serve Frontend Static Assets when present (Unified Local / Render deployment)
const frontendDir = path.resolve(__dirname, '..', 'frontend');

if (fs.existsSync(frontendDir)) {
  // Dynamic SEO endpoints
  app.get('/robots.txt', (req, res) => {
    const baseUrl = env.publicSiteUrl || `${req.protocol}://${req.get('host')}`;
    res.type('text/plain');
    res.send([
      'User-agent: *',
      'Allow: /',
      'Disallow: /dashboard',
      'Disallow: /login',
      'Disallow: /api/',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`
    ].join('\n'));
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = env.publicSiteUrl || `${req.protocol}://${req.get('host')}`;
    const publicPaths = [
      { path: '/', priority: '1.0', changefreq: 'weekly' },
      { path: '/about', priority: '0.8', changefreq: 'monthly' },
      { path: '/features', priority: '0.9', changefreq: 'weekly' },
      { path: '/contact', priority: '0.8', changefreq: 'monthly' },
      { path: '/faq', priority: '0.7', changefreq: 'monthly' },
      { path: '/privacy-policy', priority: '0.4', changefreq: 'yearly' },
      { path: '/terms', priority: '0.4', changefreq: 'yearly' }
    ];
    const today = new Date().toISOString().slice(0, 10);
    const urls = publicPaths
      .map(
        (u) =>
          `  <url>\n    <loc>${baseUrl}${u.path}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      )
      .join('\n');

    res.type('application/xml');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
  });

  const cleanRoutes = {
    '/': 'index.html',
    '/about': 'about.html',
    '/features': 'features.html',
    '/contact': 'contact.html',
    '/faq': 'faq.html',
    '/privacy-policy': 'privacy-policy.html',
    '/terms': 'terms.html',
    '/login': 'login.html',
    '/dashboard': 'dashboard.html'
  };

  for (const [routePath, fileName] of Object.entries(cleanRoutes)) {
    app.get(routePath, (req, res) => {
      if (routePath === '/dashboard' || routePath === '/login') {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      }
      res.sendFile(path.join(frontendDir, fileName));
    });
  }

  app.use('/assets', express.static(path.join(frontendDir, 'assets'), {
    maxAge: env.isProd || process.env.VERCEL ? '1d' : 0,
    etag: true
  }));
  app.use(express.static(frontendDir, { extensions: ['html'] }));

  app.use((req, res) => {
    res.status(404);
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.sendFile(path.join(frontendDir, '404.html'));
  });
}

app.use(errorHandler);

async function bootstrap() {
  await runMigrations();
  if (env.seedDemoData) {
    await seedDemoData({ force: false });
  }
  return app;
}

if (require.main === module) {
  bootstrap()
    .then(() => {
      app.listen(env.port, () => {
        console.log(`P18 BEMS running on http://localhost:${env.port} [DB: ${db.getDbMode()}]`);
      });
    })
    .catch((err) => {
      console.error('Failed to start P18 server:', err);
      process.exit(1);
    });
}

module.exports = { app, bootstrap };
