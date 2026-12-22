const express = require('express');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const cloudinary = require('cloudinary').v2;
const db = require('../db');
const auth = require('../middleware/auth');
const rateLimit = require('../middleware/rateLimit');
const { cleanString, optionalString, parseId, parseIntInRange, escapeLike } = require('../utils/validate');
const router = express.Router();
const { COURSES } = require('./colleges');
const VISIBILITIES = ['college','university','everyone'];
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const TYPES = {
  '.pdf': { mime: 'application/pdf', magic: b => b.subarray(0, 5).toString() === '%PDF-' },
  '.jpg': { mime: 'image/jpeg', magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.jpeg': { mime: 'image/jpeg', magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.png': { mime: 'image/png', magic: b => b.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) },
};
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 12, fieldSize: 10 * 1024, parts: 14 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!TYPES[ext]) return cb(new Error('Only PDF, JPG and PNG files are allowed'));
    cb(null, true);
  },
});
function sanitizeFilename(name, ext) {
  const base = path.basename(String(name || 'note')).replace(/[^\w.\- ]+/g, '_').slice(0, 100);
  return base.toLowerCase().endsWith(ext) ? base : base + ext;
}
const fileOptions = { resource_type: 'raw', type: 'authenticated' };
function uploadToCloudinary(buffer, publicId) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ ...fileOptions, public_id: publicId },
      (err, result) => (err ? reject(err) : resolve(result)));
    stream.end(buffer);
  });
}
async function isAdmin(userId) {
  const { rows } = await db.query('SELECT role FROM users WHERE id = $1', [userId]);
  return rows.length > 0 && rows[0].role === 'admin';
}
const NOTE_COLUMNS = `notes.id, notes.title, notes.subject, notes.branch, notes.semester,
  notes.description, notes.original_name, notes.uploaded_by, notes.visibility, notes.course,
  notes.college_id, notes.university_id, colleges.name AS college_name,
  universities.name AS university_name,
  to_char(notes.created_at, 'YYYY-MM-DD') AS created_at, users.name AS uploaded_by_name`;
const NOTE_JOINS = `FROM notes JOIN users ON users.id = notes.uploaded_by
  LEFT JOIN colleges ON colleges.id = notes.college_id
  LEFT JOIN universities ON universities.id = notes.university_id`;
// A viewer may see a note when it is for everyone, their own, admin, or
// scoped to their college / university. Returns viewer profile or null.
async function viewerProfile(userId) {
  const { rows } = await db.query(
    `SELECT users.id, users.role, users.college_id, colleges.university_id
     FROM users LEFT JOIN colleges ON colleges.id = users.college_id WHERE users.id = $1`, [userId]);
  return rows[0] || null;
}
function canView(note, viewer) {
  if (!viewer) return false;
  if (viewer.role === 'admin' || note.uploaded_by === viewer.id) return true;
  if (!note.visibility || note.visibility === 'everyone') return true;
  if (note.visibility === 'college') return !!viewer.college_id && note.college_id === viewer.college_id;
  if (note.visibility === 'university') return !!viewer.university_id && note.university_id === viewer.university_id;
  return false;
}
const writeLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, message: 'Too many uploads. Please try again later.' });

router.post('/', auth, writeLimit, (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 10 MB)'
        : err.message === 'Only PDF, JPG and PNG files are allowed' ? err.message
        : 'Invalid upload';
      return res.status(400).json({ message: msg });
    }
    try {
      if (!req.file) return res.status(400).json({ message: 'Please select a file to upload' });
      const ext = path.extname(req.file.originalname).toLowerCase();
      // Verify the actual file content, not just its name
      if (!TYPES[ext] || !TYPES[ext].magic(req.file.buffer)) {
        return res.status(400).json({ message: 'File content does not match a PDF, JPG or PNG file' });
      }
      const title = cleanString(req.body.title, 150);
      const subject = cleanString(req.body.subject, 100);
      const branch = cleanString(req.body.branch, 50);
      const semester = parseIntInRange(req.body.semester, 1, 12);
      const description = optionalString(req.body.description, 1000);
      if (!title || !subject || !branch || !semester) {
        return res.status(400).json({ message: 'Title, subject, branch and a valid semester (1-12) are required' });
      }
      if (req.body.description && description === null) {
        return res.status(400).json({ message: 'Description is too long (max 1000 characters)' });
      }
      const visibility = req.body.visibility ? String(req.body.visibility) : 'everyone';
      if (!VISIBILITIES.includes(visibility))
        return res.status(400).json({ message: 'Please select who can see this note' });
      const course = req.body.course ? String(req.body.course) : null;
      if (course && !COURSES.includes(course))
        return res.status(400).json({ message: 'Please select a valid course' });
      // College/university come from the uploader profile, never the client.
      const viewer = await viewerProfile(req.user.id);
      if (visibility === 'college' && !(viewer && viewer.college_id))
        return res.status(400).json({ message: 'Add your college to your account before sharing with your college only' });
      if (visibility === 'university' && !(viewer && viewer.university_id))
        return res.status(400).json({ message: 'Add your college to your account before sharing with your university only' });
      const publicId = `noteshare/${crypto.randomBytes(16).toString('hex')}${ext}`;
      await uploadToCloudinary(req.file.buffer, publicId);
      const { rows } = await db.query(
        `INSERT INTO notes (title, subject, branch, semester, description, file_public_id, original_name, uploaded_by, college_id, university_id, course, visibility)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [title, subject, branch, semester, description, publicId,
         sanitizeFilename(req.file.originalname, ext), req.user.id,
         viewer ? viewer.college_id : null, viewer ? viewer.university_id : null, course, visibility]);
      res.status(201).json({ message: 'Note uploaded successfully', noteId: rows[0].id });
    } catch (e) {
      console.error('Upload failed:', e.message);
      res.status(500).json({ message: 'Upload failed. Please try again.' });
    }
  });
});

router.get('/', auth, async (req, res, next) => {
  try {
    const viewer = await viewerProfile(req.user.id);
    const params = [req.user.id, viewer ? viewer.college_id : null, viewer ? viewer.university_id : null,
                    viewer && viewer.role === 'admin'];
    let where = ` AND ($4 OR notes.uploaded_by = $1 OR notes.visibility = 'everyone'
      OR (notes.visibility = 'college' AND $2::int IS NOT NULL AND notes.college_id = $2)
      OR (notes.visibility = 'university' AND $3::int IS NOT NULL AND notes.university_id = $3))`;
    const branch = optionalString(req.query.branch, 50);
    if (req.query.branch && !branch) return res.status(400).json({ message: 'Invalid branch filter' });
    if (branch) { params.push(branch); where += ` AND notes.branch = $${params.length}`; }
    if (req.query.semester) {
      const semester = parseIntInRange(req.query.semester, 1, 12);
      if (!semester) return res.status(400).json({ message: 'Semester must be between 1 and 12' });
      params.push(semester); where += ` AND notes.semester = $${params.length}`;
    }
    if (req.query.search) {
      const search = cleanString(req.query.search, 100);
      if (!search) return res.status(400).json({ message: 'Search text is too long' });
      params.push(`%${escapeLike(search)}%`);
      where += ` AND (notes.title ILIKE $${params.length} ESCAPE '\\' OR notes.subject ILIKE $${params.length} ESCAPE '\\')`;
    }
    if (req.query.collegeId) {
      const collegeId = parseId(req.query.collegeId);
      if (!collegeId) return res.status(400).json({ message: 'Invalid college filter' });
      params.push(collegeId); where += ` AND notes.college_id = $${params.length}`;
    }
    if (req.query.course) {
      if (!COURSES.includes(String(req.query.course)))
        return res.status(400).json({ message: 'Invalid course filter' });
      params.push(String(req.query.course)); where += ` AND notes.course = $${params.length}`;
    }
    const limit = Math.min(parseIntInRange(req.query.limit, 1, 100) || 50, 100);
    const page = parseIntInRange(req.query.page, 1, 10000) || 1;
    params.push(limit, (page - 1) * limit);
    const { rows } = await db.query(
      `SELECT ${NOTE_COLUMNS} ${NOTE_JOINS}
       WHERE TRUE ${where} ORDER BY notes.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params);
    res.json({ notes: rows, page, limit });
  } catch (e) { next(e); }
});

router.get('/:id/file', auth, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'Invalid note id' });
    const { rows } = await db.query(
      'SELECT file_public_id, original_name, uploaded_by, visibility, college_id, university_id FROM notes WHERE id = $1', [id]);
    if (rows.length === 0 || !canView(rows[0], await viewerProfile(req.user.id)))
      return res.status(404).json({ message: 'Note not found' });
    const signedUrl = cloudinary.url(rows[0].file_public_id, { ...fileOptions, sign_url: true, secure: true });
    if (new URL(signedUrl).hostname !== 'res.cloudinary.com') return res.status(502).json({ message: 'Could not fetch the file right now' });
    const upstream = await fetch(signedUrl, { signal: AbortSignal.timeout(30000) });
    if (!upstream.ok || !upstream.body) {
      console.error('Cloudinary file fetch failed with status', upstream.status);
      return res.status(502).json({ message: 'Could not fetch the file right now' });
    }
    const declared = Number(upstream.headers.get('content-length') || 0);
    if (declared > 10 * 1024 * 1024) return res.status(502).json({ message: 'File is too large to download' });
    const ext = path.extname(rows[0].original_name).toLowerCase();
    res.setHeader('Content-Type', (TYPES[ext] || {}).mime || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(sanitizeFilename(rows[0].original_name, ext || '.bin'))}`);
    let sent = 0;
    const stream = Readable.fromWeb(upstream.body);
    stream.on('data', chunk => { sent += chunk.length; if (sent > 10 * 1024 * 1024) stream.destroy(new Error('too large')); });
    stream.on('error', () => { if (!res.headersSent) res.status(502).json({ message: 'Could not fetch the file right now' }); else res.destroy(); });
    stream.pipe(res);
  } catch (e) { next(e); }
});

router.get('/:id', auth, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'Invalid note id' });
    const { rows } = await db.query(
      `SELECT ${NOTE_COLUMNS} ${NOTE_JOINS} WHERE notes.id = $1`, [id]);
    if (rows.length === 0 || !canView(rows[0], await viewerProfile(req.user.id)))
      return res.status(404).json({ message: 'Note not found' });
    res.json({ note: rows[0] });
  } catch (e) { next(e); }
});

router.delete('/:id', auth, writeLimit, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'Invalid note id' });
    const { rows } = await db.query('SELECT id, file_public_id, uploaded_by FROM notes WHERE id = $1', [id]);
    if (rows.length === 0) return res.status(404).json({ message: 'Note not found' });
    const note = rows[0];
    if (note.uploaded_by !== req.user.id && !(await isAdmin(req.user.id))) {
      return res.status(403).json({ message: 'You can only delete your own notes' });
    }
    await db.query('DELETE FROM notes WHERE id = $1', [note.id]);
    try { await cloudinary.uploader.destroy(note.file_public_id, fileOptions); }
    catch (e) { console.error('Could not delete the file from Cloudinary:', e.message); }
    res.json({ message: 'Note deleted' });
  } catch (e) { next(e); }
});
module.exports = router;
