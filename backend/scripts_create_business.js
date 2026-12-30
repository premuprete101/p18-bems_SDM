const readline = require('readline');
const bcrypt = require('bcryptjs');
const db = require('./config/db');
const { runMigrations } = require('./migrations/runner');

async function main() {
  const rl = readline.createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (q) => { process.stdout.write(q); return ((await lines.next()).value || '').trim(); };

  const slug = (await ask('Business code (jaise rahul-store): ')).toLowerCase();
  const name = await ask('Admin ka naam: ');
  const email = (await ask('Admin email: ')).toLowerCase();
  const password = await ask('Password (kam se kam 8): ');
  rl.close();

  if (!/^[a-z0-9-]{2,30}$/.test(slug)) throw new Error('Code me sirf a-z, 0-9 aur - (2 se 30).');
  if (await db.businessExists(slug)) throw new Error('Ye business code pehle se hai.');
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) throw new Error('Naam, email ya password sahi nahi.');

  await db.createBusinessStore(slug);
  await db.runAsBusiness(slug, async () => {
    await runMigrations();
    for (const [code, dept] of [['ENG', 'Operations'], ['HR', 'Human Resources'], ['FIN', 'Finance']]) {
      await db.query('INSERT INTO departments (name, code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [dept, code]);
    }
    const hash = await bcrypt.hash(password, 10);
    const user = await db.query(
      "INSERT INTO users (email, password_hash, role, full_name, is_active) VALUES ($1, $2, 'ADMIN', $3, TRUE) RETURNING id",
      [email, hash, name]
    );
    await db.query(
      "INSERT INTO employees (user_id, employee_code, job_title, employment_type, join_date, base_salary, status, is_demo) VALUES ($1, 'ADM-001', 'Owner', 'FULL_TIME', CURRENT_DATE, 0, 'ACTIVE', FALSE)",
      [user.rows[0].id]
    );
  });
  console.log(`Ban gaya. Login par business code "${slug}" likhein.`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.closeDb());
