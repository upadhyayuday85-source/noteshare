const express = require('express');
const db = require('../db');
const rateLimit = require('../middleware/rateLimit');
const { cleanString, optionalString, parseId, parseIntInRange, escapeLike, isValidEmail } = require('../utils/validate');
const router = express.Router();
const universitiesRouter = express.Router();
const COURSES = ['B.Tech', 'BCA', 'MBA', 'Diploma'];

// Public: signup picks a university first, then a college inside it.
universitiesRouter.get('/', async (req, res, next) => {
  try {
    const params = []; let where = '';
    if (req.query.search) {
      const search = cleanString(req.query.search, 100);
      if (!search) return res.status(400).json({ message: 'Search text is too long' });
      params.push(`%${escapeLike(search)}%`);
      where = `WHERE (universities.name ILIKE $1 ESCAPE '\\' OR universities.city ILIKE $1 ESCAPE '\\')`;
    }
    const limit = Math.min(parseIntInRange(req.query.limit, 1, 100) || 50, 100);
    params.push(limit);
    const { rows } = await db.query(
      `SELECT universities.id, universities.name, universities.city, universities.state,
              COUNT(colleges.id)::int AS college_count
       FROM universities LEFT JOIN colleges ON colleges.university_id = universities.id
       ${where} GROUP BY universities.id ORDER BY universities.name LIMIT $${params.length}`, params);
    res.json({ universities: rows });
  } catch (e) { next(e); }
});

// Public: needed on the signup page before login. Search by college,
// city or university name; optionally only colleges of one university.
router.get('/', async (req, res, next) => {
  try {
    const params = []; const conditions = [];
    if (req.query.universityId !== undefined) {
      const universityId = parseId(req.query.universityId);
      if (!universityId) return res.status(400).json({ message: 'Invalid university' });
      params.push(universityId);
      conditions.push(`colleges.university_id = $${params.length}`);
    }
    if (req.query.search) {
      const search = cleanString(req.query.search, 100);
      if (!search) return res.status(400).json({ message: 'Search text is too long' });
      params.push(`%${escapeLike(search)}%`);
      conditions.push(`(colleges.name ILIKE $${params.length} ESCAPE '\\' OR colleges.city ILIKE $${params.length} ESCAPE '\\'
               OR universities.name ILIKE $${params.length} ESCAPE '\\')`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(parseIntInRange(req.query.limit, 1, 100) || 50, 100);
    params.push(limit);
    const { rows } = await db.query(
      `SELECT colleges.id, colleges.name, colleges.city, colleges.state,
              colleges.university_id, universities.name AS university_name
       FROM colleges LEFT JOIN universities ON universities.id = colleges.university_id
       ${where} ORDER BY colleges.name LIMIT $${params.length}`, params);
    res.json({ colleges: rows, courses: COURSES });
  } catch (e) { next(e); }
});

// "My college is not listed" request (also usable from signup).
const requestLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: 'Too many requests. Please try again later.' });
router.post('/request', requestLimit, async (req, res, next) => {
  try {
    const name = cleanString(req.body.name, 150);
    const city = optionalString(req.body.city, 80);
    const state = optionalString(req.body.state, 80);
    const universityName = optionalString(req.body.universityName, 150);
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!name) return res.status(400).json({ message: 'Please enter your college name' });
    if ((req.body.city && city === null) || (req.body.state && state === null) ||
        (req.body.universityName && universityName === null))
      return res.status(400).json({ message: 'College details are too long' });
    if (email && !isValidEmail(email)) return res.status(400).json({ message: 'Please enter a valid email' });
    const dup = await db.query(
      `SELECT id FROM college_requests WHERE lower(name)=lower($1)
       AND coalesce(lower(city),'')=coalesce(lower($2),'') AND status='pending'`, [name, city]);
    if (dup.rows.length === 0) {
      await db.query(
        `INSERT INTO college_requests (name, city, state, university_name, requested_by_email)
         VALUES ($1,$2,$3,$4,$5)`, [name, city, state, universityName, email || null]);
    }
    res.status(201).json({ message: 'Thanks! We will add your college soon.' });
  } catch (e) { next(e); }
});
module.exports = router;
module.exports.universitiesRouter = universitiesRouter;
module.exports.COURSES = COURSES;
