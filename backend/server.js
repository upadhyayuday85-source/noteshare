require('dotenv').config();
const express = require('express');
const cors = require('cors');
const auth = require('./middleware/auth');
const rateLimit = require('./middleware/rateLimit');
const { assertJwtSecret } = require('./utils/jwtSecret');
assertJwtSecret();
const db = require('./db');
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

// Security headers (helmet-equivalent set for this API)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
if (process.env.NODE_ENV === 'production' && allowedOrigins.length === 0) {
  console.error('CORS_ORIGINS must be set in production (comma-separated frontend origins).');
  process.exit(1);
}
app.use(cors({
  credentials: true,
  origin(origin, cb) {
    if (!origin) return cb(null, true); // non-browser clients
    if (allowedOrigins.includes(origin)) return cb(null, true);
    if (process.env.NODE_ENV !== 'production' && allowedOrigins.length === 0) return cb(null, true);
    return cb(null, false);
  },
}));
app.use(express.json({ limit: '100kb' }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 600 }));

app.get('/', (req, res) => res.json({ status: 'NoteShare API is running' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Too many login attempts. Please try again in 15 minutes.' }), require('./routes/auth'));
app.use('/api/colleges', require('./routes/colleges'));
app.use('/api/universities', require('./routes/colleges').universitiesRouter);
app.use('/api/notes', require('./routes/notes'));
app.use('/api', require('./routes/doubts'));

app.get('/api/me', auth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT users.id, users.name, users.email, users.branch, users.year, users.role,
              users.course, users.college_id, colleges.name AS college_name,
              colleges.city AS college_city, universities.name AS university_name
       FROM users LEFT JOIN colleges ON colleges.id = users.college_id
       LEFT JOIN universities ON universities.id = colleges.university_id
       WHERE users.id = $1`, [req.user.id]);
    if (rows.length === 0) return res.status(401).json({ message: 'Account not found' });
    res.json({ user: rows[0] });
  } catch (e) { next(e); }
});

app.use((req, res) => res.status(404).json({ message: 'Not found' }));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(400).json({ message: 'Invalid request body' });
  }
  console.error(process.env.NODE_ENV==='production' ? ('Error: '+err.message) : err);
  res.status(500).json({ message: 'Something went wrong on the server' });
});

const PORT = process.env.PORT || 5000;
if (require.main === module) {
  db.init().then(() => {
    console.log('Database ready');
    app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
  }).catch(err => { console.error('Database setup failed:', err.message); process.exit(1); });
}
module.exports = app;
