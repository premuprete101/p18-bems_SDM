const path = require('path');
const fs = require('fs');
const os = require('os');
const { AsyncLocalStorage } = require('async_hooks');
const { Pool } = require('pg');
const env = require('./env');

// Har business ka alag database: request ke dauran "tenant" batata hai kaunsa use karna hai
const tenant = new AsyncLocalStorage();
const stores = new Map();
let pgPool = null;
let dbMode = null;

const SLUG = /^[a-z0-9-]{2,30}$/;

function mainDir() {
  const local = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'p18-bems', 'pgdata')
    : path.join(os.homedir(), '.p18-bems', 'pgdata');
  return process.env.PGLITE_DATA_DIR || local;
}
const tenantDir = (slug) => path.join(`${mainDir()}-businesses`, slug);
// PostgreSQL me har business ka apna schema; local me apna folder
const schemaName = (slug) => `biz_${slug}`;
async function businessExists(slug) {
  if (!SLUG.test(slug)) return false;
  if (!env.databaseUrl) return fs.existsSync(tenantDir(slug));
  await initDb();
  const r = await pgPool.query('SELECT 1 FROM pg_namespace WHERE nspname = $1', [schemaName(slug)]);
  return r.rows.length > 0;
}
async function createBusinessStore(slug) {
  if (!SLUG.test(slug)) throw new Error('Business code sahi nahi.');
  if (!env.databaseUrl) return;
  await initDb();
  await pgPool.query(`CREATE SCHEMA "${schemaName(slug)}"`);
}

// search_path sirf isi transaction ke liye (pooled connections par bhi safe)
async function inSchema(slug, fn) {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL search_path TO "${schemaName(slug)}"`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
const runAsBusiness = (slug, fn) => tenant.run(slug, fn);

async function initDb() {
  const slug = tenant.getStore() || '';
  if (env.databaseUrl) {
    if (!pgPool) {
      pgPool = new Pool({
        connectionString: env.databaseUrl,
        ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
        max: 10,
        idleTimeoutMillis: 30000
      });
      await pgPool.query('SELECT 1');
    }
    dbMode = 'pg';
    return null;
  }
  if (!stores.has(slug)) {
    const { PGlite } = require('@electric-sql/pglite');
    const dir = slug ? tenantDir(slug) : mainDir();
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    const store = new PGlite(dir);
    stores.set(slug, store);
  }
  const store = stores.get(slug);
  await store.waitReady;
  dbMode = 'pglite';
  return store;
}

function getDbMode() {
  return dbMode || (env.databaseUrl ? 'pg' : 'pglite');
}

async function query(sql, params = []) {
  const store = await initDb();
  if (dbMode === 'pg') {
    const slug = tenant.getStore();
    return slug ? inSchema(slug, (c) => c.query(sql, params)) : pgPool.query(sql, params);
  }
  return store.query(sql, params);
}

async function exec(sql) {
  const store = await initDb();
  if (dbMode === 'pg') {
    const slug = tenant.getStore();
    return slug ? inSchema(slug, (c) => c.query(sql)) : pgPool.query(sql);
  }
  return store.exec(sql);
}

async function withTransaction(fn) {
  const store = await initDb();
  if (dbMode === 'pg' && tenant.getStore()) {
    return inSchema(tenant.getStore(), (c) => fn({ query: (sql, params = []) => c.query(sql, params) }));
  }
  if (dbMode === 'pg') {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn({
        query: (sql, params = []) => client.query(sql, params)
      });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return store.transaction(async (tx) => {
    return fn({
      query: (sql, params = []) => tx.query(sql, params)
    });
  });
}

async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  for (const store of stores.values()) await store.close();
  stores.clear();
  dbMode = null;
}

module.exports = {
  initDb,
  businessExists,
  createBusinessStore,
  runAsBusiness,
  currentBusiness: () => tenant.getStore() || '',
  tenantDir,
  getDbMode,
  query,
  exec,
  withTransaction,
  closeDb
};
