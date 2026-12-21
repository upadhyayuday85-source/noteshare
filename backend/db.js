const { Pool } = require('pg');
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Add it to backend/.env');
  process.exit(1);
}
// Verify the database server certificate by default. If your provider uses a
// private CA, set DATABASE_SSL_CA to its PEM certificate. Only set
// DATABASE_SSL=false for a local database without TLS.
let ssl;
if (process.env.DATABASE_SSL === 'false') ssl = false;
else ssl = { rejectUnauthorized: true, ...(process.env.DATABASE_SSL_CA ? { ca: process.env.DATABASE_SSL_CA } : {}) };
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl });
async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, branch TEXT, year INTEGER,
      role TEXT NOT NULL DEFAULT 'student', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS notes (
      id SERIAL PRIMARY KEY, title TEXT NOT NULL, subject TEXT NOT NULL,
      branch TEXT NOT NULL, semester INTEGER NOT NULL, description TEXT,
      file_public_id TEXT NOT NULL, original_name TEXT NOT NULL,
      uploaded_by INTEGER NOT NULL REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS doubts (
      id SERIAL PRIMARY KEY, note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id), question TEXT NOT NULL,
      is_solved BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS replies (
      id SERIAL PRIMARY KEY, doubt_id INTEGER NOT NULL REFERENCES doubts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id), answer TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
  `);
  // DPDP consent / age columns (added after first release)
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth DATE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS guardian_email TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_unsubscribed_at TIMESTAMPTZ;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
}
module.exports = { pool, init, query: (t, p) => pool.query(t, p) };
