const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const auth = require('../middleware/auth');
const { isValidEmail, cleanString, optionalString, parseIntInRange, parseId } = require('../utils/validate');
const { COURSES } = require('./colleges');
const { setAuthCookies, clearAuthCookies } = require('../utils/cookies');
const totp = require('../utils/totp');
const router = express.Router();
const DUMMY_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

router.post('/signup', async (req, res, next) => {
  try {
    const name = cleanString(req.body.name, 100);
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body.password;
    const branch = optionalString(req.body.branch, 50);
    const year = parseIntInRange(req.body.year, 1, 6);
    if (!name || !isValidEmail(email) || typeof password !== 'string')
      return res.status(400).json({ message: 'A valid name, email and password are required' });
    if (req.body.branch && branch === null) return res.status(400).json({ message: 'Branch is too long' });
    if (year === undefined) return res.status(400).json({ message: 'Year must be between 1 and 6' });
    if (password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
    if (Buffer.byteLength(password) > 72) return res.status(400).json({ message: 'Password is too long (max 72 bytes)' });
    // DPDP: consent + age check; under-18 needs guardian email
    if (req.body.consent !== true)
      return res.status(400).json({ message: 'Please agree to the Terms of Use and Privacy Policy' });
    const dob = new Date(String(req.body.dateOfBirth || '') + 'T00:00:00Z');
    if (!req.body.dateOfBirth || Number.isNaN(dob.getTime()))
      return res.status(400).json({ message: 'Please enter a valid date of birth' });
    const now = new Date();
    let age = now.getUTCFullYear() - dob.getUTCFullYear();
    if (now < new Date(Date.UTC(now.getUTCFullYear(), dob.getUTCMonth(), dob.getUTCDate()))) age -= 1;
    if (age < 0 || age > 120) return res.status(400).json({ message: 'Please enter a valid date of birth' });
    const guardian = String(req.body.guardianEmail || '').trim().toLowerCase();
    if (age < 18 && !isValidEmail(guardian))
      return res.status(400).json({ message: 'Users under 18 need a parent or guardian email for consent' });
    const course = req.body.course ? String(req.body.course) : null;
    if (course && !COURSES.includes(course))
      return res.status(400).json({ message: 'Please select a valid course' });
    let collegeId = null;
    if (req.body.collegeId) {
      collegeId = parseId(req.body.collegeId);
      if (!collegeId) return res.status(400).json({ message: 'Please select a valid college' });
      const found = await db.query('SELECT id FROM colleges WHERE id = $1', [collegeId]);
      if (found.rows.length === 0) return res.status(400).json({ message: 'Please select a valid college' });
    }
    const reqCollege = req.body.collegeRequest;
    let collegeRequest = null;
    if (!collegeId && reqCollege) {
      const rName = cleanString(reqCollege.name, 150);
      if (!rName) return res.status(400).json({ message: 'Please enter your college name' });
      collegeRequest = { name: rName, city: optionalString(reqCollege.city, 80),
        state: optionalString(reqCollege.state, 80), universityName: optionalString(reqCollege.universityName, 150) };
      if ((reqCollege.city && collegeRequest.city === null) || (reqCollege.state && collegeRequest.state === null) ||
          (reqCollege.universityName && collegeRequest.universityName === null))
        return res.status(400).json({ message: 'College details are too long' });
    }
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) return res.status(409).json({ message: 'This email is already registered' });
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await db.query(
      `INSERT INTO users (name,email,password_hash,branch,year,date_of_birth,guardian_email,consent_at,marketing_opt_in,college_id,course)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),$8,$9,$10) RETURNING id`,
      [name, email, hash, branch, year, req.body.dateOfBirth, age < 18 ? guardian : null, req.body.marketingOptIn === true, collegeId, course]);
    if (collegeRequest) {
      await db.query(
        `INSERT INTO college_requests (name, city, state, university_name, requested_by_email)
         VALUES ($1,$2,$3,$4,$5)`,
        [collegeRequest.name, collegeRequest.city, collegeRequest.state, collegeRequest.universityName, email]);
    }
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
    if (user.mfa_enabled) {
      if (!req.body.totpCode) return res.status(401).json({ message: 'Enter your 6-digit authenticator code', mfaRequired: true });
      if (!totp.verify(user.mfa_secret, req.body.totpCode))
        return res.status(401).json({ message: 'Invalid authenticator code', mfaRequired: true });
    }
    const token = jwt.sign({ id: user.id, name: user.name }, process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1d' });
    setAuthCookies(res, token);
    // Token no longer returned to JS: it lives only in the httpOnly cookie.
    let college = null;
    if (user.college_id) {
      const c = await db.query(
        `SELECT colleges.id, colleges.name, colleges.city, universities.name AS university_name
         FROM colleges LEFT JOIN universities ON universities.id = colleges.university_id
         WHERE colleges.id = $1`, [user.college_id]);
      college = c.rows[0] || null;
    }
    res.json({ user: { id: user.id, name: user.name, email: user.email,
      branch: user.branch, year: user.year, role: user.role, course: user.course || null,
      college, mfaEnabled: !!user.mfa_enabled } });
  } catch (e) { next(e); }
});

router.post('/logout', (req, res) => { clearAuthCookies(res); res.json({ message: 'Logged out' }); });

// Optional MFA (TOTP): setup returns secret once, enable verifies a code.
router.post('/mfa/setup', auth, async (req, res, next) => {
  try {
    const secret = totp.generateSecret();
    await db.query('UPDATE users SET mfa_secret=$1, mfa_enabled=FALSE WHERE id=$2', [secret, req.user.id]);
    const { rows } = await db.query('SELECT email FROM users WHERE id=$1', [req.user.id]);
    res.json({ secret, otpauthUrl: `otpauth://totp/NoteShare:${encodeURIComponent(rows[0].email)}?secret=${secret}&issuer=NoteShare` });
  } catch (e) { next(e); }
});
router.post('/mfa/enable', auth, async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT mfa_secret FROM users WHERE id=$1', [req.user.id]);
    if (!rows[0] || !totp.verify(rows[0].mfa_secret, req.body.totpCode))
      return res.status(400).json({ message: 'Invalid authenticator code' });
    await db.query('UPDATE users SET mfa_enabled=TRUE WHERE id=$1', [req.user.id]);
    res.json({ message: 'Two-factor authentication enabled' });
  } catch (e) { next(e); }
});
router.post('/mfa/disable', auth, async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT mfa_secret, mfa_enabled FROM users WHERE id=$1', [req.user.id]);
    if (rows[0] && rows[0].mfa_enabled && !totp.verify(rows[0].mfa_secret, req.body.totpCode))
      return res.status(400).json({ message: 'Invalid authenticator code' });
    await db.query('UPDATE users SET mfa_secret=NULL, mfa_enabled=FALSE WHERE id=$1', [req.user.id]);
    res.json({ message: 'Two-factor authentication disabled' });
  } catch (e) { next(e); }
});

router.post('/unsubscribe', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) return res.status(400).json({ message: 'Email is required' });
    await db.query('UPDATE users SET marketing_opt_in=FALSE, marketing_unsubscribed_at=NOW() WHERE email=$1', [email]);
    res.json({ message: 'You have been unsubscribed from NoteShare update emails.' });
  } catch (e) { next(e); }
});
module.exports = router;
