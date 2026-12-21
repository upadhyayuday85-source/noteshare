const API_URL = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  ? 'http://localhost:5000/api'
  : 'https://noteshare-api-pcj7.onrender.com/api';

// Auth token lives in an httpOnly cookie set by the server; JS never sees it.
// Only non-sensitive user info is kept locally for display.
function saveAuth(user) {
  localStorage.removeItem('token');
  localStorage.setItem('user', JSON.stringify(user));
}
function getToken() { // legacy name: truthy when a user session is present
  return localStorage.getItem('user') ? 'cookie-session' : null;
}
function csrfToken() {
  const m = document.cookie.match(/(?:^|;\s*)ns_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
async function logout() {
  try { await fetch(`${API_URL}/auth/logout`, { method: 'POST' }); } catch (e) {}
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = 'login.html';
}
// Wrap fetch: send cookies + CSRF header to our API, drop Bearer headers.
const _fetch = window.fetch.bind(window);
window.fetch = (url, opts = {}) => {
  if (typeof url === 'string' && url.startsWith(API_URL)) {
    opts = { ...opts, credentials: 'include' };
    const headers = new Headers(opts.headers || {});
    headers.delete('Authorization');
    if (opts.method && !['GET', 'HEAD'].includes(opts.method.toUpperCase()))
      headers.set('X-CSRF-Token', csrfToken());
    opts.headers = headers;
  }
  return _fetch(url, opts);
};
