const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { isValidEmail, cleanString, optionalString, parseIntInRange } = require('../utils/validate');
const router = express.Router();
// Compared against when the email does not exist, so response timing
// does not reveal whether an account is registered.
const DUMMY_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

router.post('/signup', async (req, res, next) => {
  try {
    const name = cleanString(req.body.name, 100);
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body.password;
    const branch = optionalString(req.body.branch, 50);
    const year = parseIntInRange(req.body.year, 1, 6);
    if (!name || !isValidEmail(email) || typeof password !== 'string') {
      return res.status(400).json({ message: 'A valid name, email and password are required' });
    }
    if (req.body.branch && branch === null) return res.status(400).json({ message: 'Branch is too long' });
    if (year === undefined) return res.status(400).json({ message: 'Year must be between 1 and 6' });
    if (password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
    if (Buffer.byteLength(password) > 72) return res.status(400).json({ message: 'Password is too long (max 72 bytes)' });

    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) return res.status(409).json({ message: 'This email is already registered' });

    const hash = await bcrypt.hash(password, 12);
    const { rows } = await db.query(
      'INSERT INTO users (name, email, password_hash, branch, year) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [name, email, hash, branch, year]);
    res.status(201).json({ message: 'Signup successful', userId: rows[0].id });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ message: 'This email is already registered' });
    next(e);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!isValidEmail(email) || !password || Buffer.byteLength(password) > 72) {
      await bcrypt.compare(password.slice(0, 72), DUMMY_HASH);
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ message: 'Invalid email or password' });

    const token = jwt.sign({ id: user.id, name: user.name }, process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email,
      branch: user.branch, year: user.year, role: user.role } });
  } catch (e) { next(e); }
});
module.exports = router;
