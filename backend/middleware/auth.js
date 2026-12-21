const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { parseCookies } = require('../utils/cookies');
// Auth via httpOnly cookie (preferred) or Bearer header (API clients).
// Cookie-authenticated state-changing requests must send double-submit
// CSRF token: X-CSRF-Token header == ns_csrf cookie.
module.exports = (req, res, next) => {
  const cookies = parseCookies(req);
  const header = req.headers.authorization;
  let token = null, viaCookie = false;
  if (cookies.ns_token) { token = cookies.ns_token; viaCookie = true; }
  else if (header && header.startsWith('Bearer ')) token = header.slice(7);
  if (!token) return res.status(401).json({ message: 'Please log in first' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!Number.isInteger(req.user.id)) throw new Error('bad token');
  } catch { return res.status(401).json({ message: 'Session expired. Please log in again' }); }
  if (viaCookie && !['GET','HEAD','OPTIONS'].includes(req.method)) {
    const sent = String(req.headers['x-csrf-token'] || '');
    const expected = String(cookies.ns_csrf || '');
    if (!sent || !expected || sent.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected))) {
      return res.status(403).json({ message: 'Invalid CSRF token. Please refresh and try again.' });
    }
  }
  next();
};
