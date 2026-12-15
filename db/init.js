require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('./pool');

async function initDb() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  // Ensure schema upgrades work smoothly even if older tables existed
  await pool.query(`
    ALTER TABLE IF EXISTS questions
      ADD COLUMN IF NOT EXISTS title VARCHAR(200),
      ADD COLUMN IF NOT EXISTS difficulty VARCHAR(20) NOT NULL DEFAULT 'Medium',
      ADD COLUMN IF NOT EXISTS constraints TEXT,
      ADD COLUMN IF NOT EXISTS starter_code_c TEXT,
      ADD COLUMN IF NOT EXISTS starter_code_cpp TEXT;
    ALTER TABLE IF EXISTS answers
      ADD COLUMN IF NOT EXISTS language VARCHAR(16) DEFAULT 'cpp',
      ADD COLUMN IF NOT EXISTS testcases_passed INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS total_testcases INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS last_run_summary JSONB;
  `).catch(() => {});

  await pool.query(sql);
  console.log('Database schema initialized successfully.');
}

if (require.main === module) {
  initDb()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });
}

module.exports = { initDb };
