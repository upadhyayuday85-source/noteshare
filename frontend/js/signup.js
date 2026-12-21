// If already logged in, go to home
if (getToken()) {
  window.location.href = 'home.html';
}

const form = document.getElementById('signupForm');
const message = document.getElementById('message');
const submitBtn = document.getElementById('submitBtn');
const dobInput = document.getElementById('dateOfBirth');
const guardianField = document.getElementById('guardianField');
const guardianInput = document.getElementById('guardianEmail');

function ageFromDob(value) {
  if (!value) return null;
  const dob = new Date(value + 'T00:00:00');
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  if (now < new Date(now.getFullYear(), dob.getMonth(), dob.getDate())) age -= 1;
  return age;
}

dobInput.addEventListener('change', () => {
  const age = ageFromDob(dobInput.value);
  const minor = age !== null && age < 18;
  guardianField.hidden = !minor;
  guardianInput.required = minor;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  message.className = 'message';
  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating account...';

  const age = ageFromDob(dobInput.value);
  if (age === null || age < 0 || age > 120) {
    message.textContent = 'Please enter a valid date of birth.';
    message.className = 'message error';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign Up';
    return;
  }
  if (age < 18 && !guardianInput.value.trim()) {
    guardianField.hidden = false;
    message.textContent = 'Users under 18 need a parent or guardian email for consent.';
    message.className = 'message error';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign Up';
    return;
  }
  if (!document.getElementById('consent').checked) {
    message.textContent = 'Please agree to the Terms of Use and Privacy Policy.';
    message.className = 'message error';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign Up';
    return;
  }

  const body = {
    name: document.getElementById('name').value.trim(),
    email: document.getElementById('email').value.trim(),
    password: document.getElementById('password').value,
    branch: document.getElementById('branch').value,
    year: Number(document.getElementById('year').value),
    dateOfBirth: dobInput.value,
    guardianEmail: age < 18 ? guardianInput.value.trim() : null,
    consent: true,
    marketingOptIn: document.getElementById('marketingOptIn').checked,
  };

  try {
    const res = await fetch(`${API_URL}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();

    if (!res.ok) {
      message.textContent = data.message;
      message.className = 'message error';
    } else {
      message.textContent = 'Account created! Redirecting to login...';
      message.className = 'message success';
      setTimeout(() => (window.location.href = 'login.html'), 1200);
    }
  } catch (err) {
    message.textContent = 'Cannot connect to the server. Please try again.';
    message.className = 'message error';
  }

  submitBtn.disabled = false;
  submitBtn.textContent = 'Sign Up';
});