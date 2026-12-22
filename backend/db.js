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
    CREATE TABLE IF NOT EXISTS universities (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, city TEXT, state TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS colleges (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, city TEXT, state TEXT,
      university_id INTEGER REFERENCES universities(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(name, city));
    CREATE TABLE IF NOT EXISTS college_requests (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, city TEXT, state TEXT,
      university_name TEXT, requested_by_email TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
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
    ALTER TABLE users ADD COLUMN IF NOT EXISTS college_id INTEGER REFERENCES colleges(id);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS course TEXT CHECK (course IN ('B.Tech','BCA','MBA','Diploma'));
    ALTER TABLE notes ADD COLUMN IF NOT EXISTS college_id INTEGER REFERENCES colleges(id);
    ALTER TABLE notes ADD COLUMN IF NOT EXISTS university_id INTEGER REFERENCES universities(id);
    ALTER TABLE notes ADD COLUMN IF NOT EXISTS course TEXT CHECK (course IN ('B.Tech','BCA','MBA','Diploma'));
    ALTER TABLE notes ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'everyone'
      CHECK (visibility IN ('college','university','everyone'));
  `);
  await seedColleges();
}

const SEED = [
 // [university, universityCity, state, [[college, city], ...]]
 ['Dr. A.P.J. Abdul Kalam Technical University','Lucknow','Uttar Pradesh',[['Meerut Institute of Engineering and Technology (MIET)','Meerut'],['KIET Group of Institutions','Ghaziabad'],['ABES Engineering College','Ghaziabad'],['Galgotias College of Engineering and Technology','Greater Noida'],['GL Bajaj Institute of Technology and Management','Greater Noida'],['Noida Institute of Engineering and Technology','Greater Noida'],['Ajay Kumar Garg Engineering College','Ghaziabad'],['IMS Engineering College','Ghaziabad']]],
 ['Chaudhary Charan Singh University','Meerut','Uttar Pradesh',[['Meerut College','Meerut'],['Nanak Chand Anglo Sanskrit College','Meerut'],['Ismail National Mahila PG College','Meerut']]],
 ['Delhi University','New Delhi','Delhi',[['Hindu College','New Delhi'],['Miranda House','New Delhi'],['Hansraj College','New Delhi'],['Kirori Mal College','New Delhi'],['Sri Venkateswara College','New Delhi']]],
 ['Guru Gobind Singh Indraprastha University','New Delhi','Delhi',[['Maharaja Agrasen Institute of Technology','New Delhi'],['Bharati Vidyapeeth College of Engineering','New Delhi'],['Vivekananda Institute of Professional Studies','New Delhi']]],
 ['Indian Institute of Technology Delhi','New Delhi','Delhi',[['IIT Delhi','New Delhi']]],
 ['Indian Institute of Technology Bombay','Mumbai','Maharashtra',[['IIT Bombay','Mumbai']]],
 ['Indian Institute of Technology Madras','Chennai','Tamil Nadu',[['IIT Madras','Chennai']]],
 ['National Institute of Technology Trichy','Tiruchirappalli','Tamil Nadu',[['NIT Trichy','Tiruchirappalli']]],
 ['Anna University','Chennai','Tamil Nadu',[['College of Engineering Guindy','Chennai'],['Madras Institute of Technology','Chennai']]],
 ['Savitribai Phule Pune University','Pune','Maharashtra',[['College of Engineering Pune','Pune'],['Pune Institute of Computer Technology','Pune'],['Fergusson College','Pune']]],
 ['Visvesvaraya Technological University','Belagavi','Karnataka',[['RV College of Engineering','Bengaluru'],['BMS College of Engineering','Bengaluru'],['PES University','Bengaluru']]],
 ['Jawaharlal Nehru Technological University Hyderabad','Hyderabad','Telangana',[['JNTUH College of Engineering','Hyderabad'],['CVR College of Engineering','Hyderabad']]],
 ['Maulana Abul Kalam Azad University of Technology','Kolkata','West Bengal',[['Heritage Institute of Technology','Kolkata'],['Institute of Engineering and Management','Kolkata']]],
 ['Gujarat Technological University','Ahmedabad','Gujarat',[['LD College of Engineering','Ahmedabad'],['VGEC Chandkheda','Gandhinagar']]],
 ['Rajasthan Technical University','Kota','Rajasthan',[['Poornima College of Engineering','Jaipur'],['Swami Keshvanand Institute of Technology','Jaipur']]],
 ['Panjab University','Chandigarh','Chandigarh',[['University Institute of Engineering and Technology','Chandigarh'],['DAV College Chandigarh','Chandigarh']]],
 ['Chandigarh University','Mohali','Punjab',[['Chandigarh University','Mohali']]],
 ['Lovely Professional University','Phagwara','Punjab',[['Lovely Professional University','Phagwara']]],
 ['Amity University','Noida','Uttar Pradesh',[['Amity University Noida','Noida']]],
 ['Sharda University','Greater Noida','Uttar Pradesh',[['Sharda University','Greater Noida']]],
 ['Bennett University','Greater Noida','Uttar Pradesh',[['Bennett University','Greater Noida']]],
 ['Vellore Institute of Technology','Vellore','Tamil Nadu',[['VIT Vellore','Vellore']]],
 ['SRM Institute of Science and Technology','Chennai','Tamil Nadu',[['SRM Institute of Science and Technology','Chennai']]],
 ['Manipal Academy of Higher Education','Manipal','Karnataka',[['Manipal Institute of Technology','Manipal']]],
];
async function seedColleges() {
  for (const [uni, uniCity, state, colleges] of SEED) {
    const { rows } = await pool.query(
      `INSERT INTO universities (name, city, state) VALUES ($1,$2,$3)
       ON CONFLICT (name) DO UPDATE SET city=EXCLUDED.city, state=EXCLUDED.state RETURNING id`,
      [uni, uniCity, state]);
    for (const [name, city] of colleges) {
      await pool.query(
        `INSERT INTO colleges (name, city, state, university_id) VALUES ($1,$2,$3,$4)
         ON CONFLICT (name, city) DO UPDATE SET state=EXCLUDED.state, university_id=EXCLUDED.university_id`,
        [name, city, state, rows[0].id]);
    }
  }
}

module.exports = { pool, init, query: (t, p) => pool.query(t, p) };
