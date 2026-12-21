// If already logged in, go to home
if (getToken()) {
  window.location.href = 'home.html';
}

const form = document.getElementById('loginForm');
const message = document.getElementById('message');
const submitBtn = document.getElementById('submitBtn');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  message.className = 'message';
  submitBtn.disabled = true;
  submitBtn.textContent = 'Logging in...';

  const body = {
    email: document.getElementById('email').value.trim(),
    password: document.getElementById('password').value,
  };

  try {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();

    if (!res.ok && data.mfaRequired && !body.totpCode) {
      const code = window.prompt('Enter your 6-digit authenticator code');
      if (code) {
        body.totpCode = code.trim();
        const res2 = await fetch(`${API_URL}/auth/login`, { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data2 = await res2.json();
        if (res2.ok) { saveAuth(data2.user); window.location.href = 'home.html'; return; }
        message.textContent = data2.message; message.className = 'message error';
      } else { message.textContent = data.message; message.className = 'message error'; }
    } else if (!res.ok) {
      message.textContent = data.message;
      message.className = 'message error';
    } else {
      saveAuth(data.user);
      window.location.href = 'home.html';
      return;
    }
  } catch (err) {
    message.textContent = 'Cannot connect to the server. Please try again.';
    message.className = 'message error';
  }

  submitBtn.disabled = false;
  submitBtn.textContent = 'Log In';
});