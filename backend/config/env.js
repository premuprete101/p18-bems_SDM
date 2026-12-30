const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const rootEnv = path.resolve(__dirname, '..', '..', '.env');
const backendEnv = path.resolve(__dirname, '..', '.env');

if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
} else if (fs.existsSync(backendEnv)) {
  dotenv.config({ path: backendEnv });
}

const isProd = process.env.NODE_ENV === 'production';

if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('change-this'))) {
  throw new Error('FATAL: JWT_SECRET environment variable must be set to a strong secret in production.');
}

if (process.env.VERCEL && !process.env.DATABASE_URL) {
  throw new Error('FATAL: Vercel par DATABASE_URL zaroori hai.');
}

const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:4000,http://127.0.0.1:4000')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const defaultPublicUrl = isProd || process.env.VERCEL ? 'https://p18-bems.vercel.app' : 'http://localhost:4000';

module.exports = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  databaseUrl: process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : '',
  databaseSsl: process.env.DATABASE_SSL === 'true',
  jwtSecret: process.env.JWT_SECRET || 'p18-local-dev-jwt-secret-change-before-production-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigins,
  publicSiteUrl: (process.env.PUBLIC_SITE_URL || defaultPublicUrl).replace(/\/+$/, ''),
  // Live site par demo accounts kabhi nahi bante
  seedDemoData: !isProd && !process.env.VERCEL && process.env.SEED_DEMO_DATA !== 'false',
  aiApiKey: process.env.AI_API_KEY ? process.env.AI_API_KEY.trim() : '',
  aiModel: process.env.AI_MODEL ? process.env.AI_MODEL.trim() : ''
};
