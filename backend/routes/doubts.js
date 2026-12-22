const express = require('express');
const db = require('../db');
const auth = require('../middleware/auth');
const rateLimit = require('../middleware/rateLimit');
const { parseId, cleanString, parseIntInRange } = require('../utils/validate');
const writeLimit = rateLimit({ windowMs: 60*60*1000, max: 100, message: 'Too many posts. Please try again later.' });

const router = express.Router();

async function isAdmin(userId) {
  const { rows } = await db.query('SELECT role FROM users WHERE id = $1', [userId]);
  return rows.length > 0 && rows[0].role === 'admin';
}

async function canAccessNote(noteId, userId) {
  const { rows } = await db.query(
    `SELECT notes.uploaded_by, notes.visibility, notes.college_id, notes.university_id,
            users.role, users.college_id AS viewer_college_id, colleges.university_id AS viewer_university_id
     FROM notes, users LEFT JOIN colleges ON colleges.id = users.college_id
     WHERE notes.id = $1 AND users.id = $2`, [noteId, userId]);
  const n = rows[0]; if (!n) return false;
  if (n.role === 'admin' || n.uploaded_by === userId) return true;
  if (!n.visibility || n.visibility === 'everyone') return true;
  if (n.visibility === 'college') return !!n.viewer_college_id && n.college_id === n.viewer_college_id;
  if (n.visibility === 'university') return !!n.viewer_university_id && n.university_id === n.viewer_university_id;
  return false;
}
// LIST DOUBTS OF A NOTE (with replies)
router.get('/notes/:noteId/doubts', auth, async (req, res, next) => { try {
  const noteId = parseId(req.params.noteId); if (!noteId) return res.status(400).json({message:'Invalid note id'});
  if (!(await canAccessNote(noteId, req.user.id))) {
    return res.status(404).json({ message: 'Note not found' });
  }

  const doubtsResult = await db.query(
    `SELECT doubts.id, doubts.question, doubts.is_solved, doubts.user_id,
            to_char(doubts.created_at, 'YYYY-MM-DD') AS created_at,
            users.name AS user_name
     FROM doubts JOIN users ON users.id = doubts.user_id
     WHERE doubts.note_id = $1
     ORDER BY doubts.created_at DESC LIMIT $2 OFFSET $3`,
    [noteId, Math.min(parseIntInRange(req.query.limit,1,100)||50,100), ((parseIntInRange(req.query.page,1,10000)||1)-1)*(Math.min(parseIntInRange(req.query.limit,1,100)||50,100))]
  );
  const doubts = doubtsResult.rows;
  doubts.forEach((d) => (d.replies = []));

  if (doubts.length > 0) {
    const repliesResult = await db.query(
      `SELECT replies.id, replies.doubt_id, replies.answer, replies.user_id,
              to_char(replies.created_at, 'YYYY-MM-DD') AS created_at,
              users.name AS user_name
       FROM replies JOIN users ON users.id = replies.user_id
       WHERE replies.doubt_id = ANY($1::int[])
       ORDER BY replies.created_at ASC`,
      [doubts.map((d) => d.id)]
    );
    repliesResult.rows.forEach((r) => {
      doubts.find((d) => d.id === r.doubt_id).replies.push(r);
    });
  }

  res.json({ doubts });
} catch(e){next(e)} });

// POST A DOUBT
router.post('/notes/:noteId/doubts', auth, writeLimit, async (req, res, next) => { try {
  const noteId = parseId(req.params.noteId); if (!noteId) return res.status(400).json({message:'Invalid note id'});
  const question = cleanString(req.body.question, 1000) || '';
  if (!question) {
    return res.status(400).json({ message: 'Please write your doubt' });
  }
  if (question.length > 1000) {
    return res.status(400).json({ message: 'Doubt is too long (max 1000 characters)' });
  }

  if (!(await canAccessNote(noteId, req.user.id))) {
    return res.status(404).json({ message: 'Note not found' });
  }

  const { rows } = await db.query(
    'INSERT INTO doubts (note_id, user_id, question) VALUES ($1, $2, $3) RETURNING id',
    [noteId, req.user.id, question]
  );
  res.status(201).json({ message: 'Doubt posted', doubtId: rows[0].id });
} catch(e){next(e)} });

// REPLY TO A DOUBT
router.post('/doubts/:doubtId/replies', auth, writeLimit, async (req, res, next) => { try {
  const doubtId = parseId(req.params.doubtId); if (!doubtId) return res.status(400).json({message:'Invalid doubt id'});
  const answer = cleanString(req.body.answer, 1000) || '';
  if (!answer) {
    return res.status(400).json({ message: 'Please write your reply' });
  }
  if (answer.length > 1000) {
    return res.status(400).json({ message: 'Reply is too long (max 1000 characters)' });
  }

  const doubt = await db.query('SELECT id FROM doubts WHERE id = $1', [doubtId]);
  if (doubt.rows.length === 0) {
    return res.status(404).json({ message: 'Doubt not found' });
  }

  const { rows } = await db.query(
    'INSERT INTO replies (doubt_id, user_id, answer) VALUES ($1, $2, $3) RETURNING id',
    [doubtId, req.user.id, answer]
  );
  res.status(201).json({ message: 'Reply posted', replyId: rows[0].id });
} catch(e){next(e)} });

// MARK A DOUBT SOLVED / UNSOLVED (only the person who asked it)
router.patch('/doubts/:doubtId/solved', auth, writeLimit, async (req, res, next) => { try {
  const doubtId = parseId(req.params.doubtId); if (!doubtId) return res.status(400).json({message:'Invalid doubt id'});
  const { rows } = await db.query('SELECT id, user_id FROM doubts WHERE id = $1', [doubtId]);
  if (rows.length === 0) {
    return res.status(404).json({ message: 'Doubt not found' });
  }
  if (rows[0].user_id !== req.user.id) {
    return res.status(403).json({ message: 'Only the person who asked can mark it solved' });
  }

  await db.query('UPDATE doubts SET is_solved = NOT is_solved WHERE id = $1', [rows[0].id]);
  res.json({ message: 'Updated' });
} catch(e){next(e)} });

// DELETE A DOUBT (the person who asked it, or an admin)
router.delete('/doubts/:doubtId', auth, writeLimit, async (req, res, next) => { try {
  const doubtId = parseId(req.params.doubtId); if (!doubtId) return res.status(400).json({message:'Invalid doubt id'});
  const { rows } = await db.query('SELECT id, user_id FROM doubts WHERE id = $1', [doubtId]);
  if (rows.length === 0) {
    return res.status(404).json({ message: 'Doubt not found' });
  }

  if (rows[0].user_id !== req.user.id && !(await isAdmin(req.user.id))) {
    return res.status(403).json({ message: 'You can only delete your own doubts' });
  }

  await db.query('DELETE FROM doubts WHERE id = $1', [rows[0].id]);
  res.json({ message: 'Doubt deleted' });
} catch(e){next(e)} });

module.exports = router;