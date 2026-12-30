const db = require('../config/db');
const { seedDemoData } = require('./demoSeed');

const force = process.argv.includes('--force');

seedDemoData({ force })
  .then((res) => {
    console.log('Seed result:', res);
    return db.closeDb();
  })
  .catch(async (err) => {
    console.error('Seed failed:', err);
    await db.closeDb();
    process.exit(1);
  });
