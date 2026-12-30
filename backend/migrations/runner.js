const fs = require('fs');
const path = require('path');
const db = require('../config/db');

async function runMigrations() {
  await db.initDb();
  const migrationsDir = __dirname;
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  // Ensure schema_migrations exists first
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      filename VARCHAR(255) NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await db.query('SELECT filename FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.filename));

  const ran = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING', [file]);
    ran.push(file);
  }
  return ran;
}

if (require.main === module) {
  runMigrations()
    .then((ran) => {
      console.log(`Migrations complete (${db.getDbMode()}):`, ran.length ? ran.join(', ') : 'up to date');
      return db.closeDb();
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await db.closeDb();
      process.exit(1);
    });
}

module.exports = { runMigrations };
