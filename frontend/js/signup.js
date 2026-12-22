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

const universitySearch = document.getElementById('universitySearch');
const universitySelect = document.getElementById('university');
const universityHint = document.getElementById('universityHint');
const collegeSearch = document.getElementById('collegeSearch');
const collegeSelect = document.getElementById('college');
const collegeHint = document.getElementById('collegeHint');
const notListed = document.getElementById('collegeNotListed');
const requestFields = document.getElementById('collegeRequestFields');
let universityTimer; let collegeTimer;

async function searchUniversities() {
  const q = universitySearch.value.trim();
  try {
    const res = await fetch(`${API_URL}/universities?search=${encodeURIComponent(q)}&limit=20`);
    const data = await res.json();
    universitySelect.innerHTML = '';
    (data.universities || []).forEach((u) => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = `${u.name}${u.city ? ', ' + u.city : ''}`;
      universitySelect.appendChild(opt);
    });
    universitySelect.hidden = !(data.universities && data.universities.length);
    universityHint.textContent = data.universities && data.universities.length
      ? 'Pick your university from the list.'
      : 'No university found. Tick "My college is not listed" below.';
  } catch (e) { universityHint.textContent = 'Could not load universities. Please try again.'; }
}
universitySearch.addEventListener('input', () => {
  universitySelect.value = '';
  resetCollegePicker();
  clearTimeout(universityTimer);
  universityTimer = setTimeout(searchUniversities, 300);
});
universitySearch.addEventListener('focus', () => { if (!universitySelect.value) searchUniversities(); });

function resetCollegePicker() {
  collegeSearch.value = '';
  collegeSelect.innerHTML = '';
  collegeSelect.hidden = true;
  collegeSearch.disabled = true;
  collegeHint.textContent = 'Select a university first.';
}
async function loadColleges() {
  if (!universitySelect.value) return;
  const q = collegeSearch.value.trim();
  try {
    const res = await fetch(`${API_URL}/colleges?universityId=${encodeURIComponent(universitySelect.value)}&search=${encodeURIComponent(q)}&limit=50`);
    const data = await res.json();
    collegeSelect.innerHTML = '';
    (data.colleges || []).forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.name}${c.city ? ', ' + c.city : ''}`;
      collegeSelect.appendChild(opt);
    });
    collegeSelect.hidden = !(data.colleges && data.colleges.length);
    collegeHint.textContent = data.colleges && data.colleges.length
      ? 'Pick your college from the list.'
      : 'No college found in this university. Tick "My college is not listed" below.';
  } catch (e) { collegeHint.textContent = 'Could not load colleges. Please try again.'; }
}
universitySelect.addEventListener('change', () => {
  collegeSearch.disabled = false;
  collegeSearch.value = '';
  loadColleges();
});
collegeSearch.addEventListener('input', () => {
  collegeSelect.value = '';
  clearTimeout(collegeTimer);
  collegeTimer = setTimeout(loadColleges, 300);
});
notListed.addEventListener('change', () => {
  requestFields.hidden = !notListed.checked;
  universitySearch.disabled = notListed.checked;
  universitySelect.hidden = true;
  collegeSearch.disabled = notListed.checked || !universitySelect.value;
  collegeSelect.hidden = true;
  document.getElementById('requestCollegeName').required = notListed.checked;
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

  if (!notListed.checked && !collegeSelect.value) {
    message.textContent = 'Please select your university and college, or tick "My college is not listed".';
    message.className = 'message error';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign Up';
    return;
  }
  if (notListed.checked && !document.getElementById('requestCollegeName').value.trim()) {
    message.textContent = 'Please enter your college name.';
    message.className = 'message error';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign Up';
    return;
  }

  const body = {
    course: document.getElementById('course').value,
    collegeId: notListed.checked ? null : Number(collegeSelect.value),
    collegeRequest: notListed.checked ? {
      name: document.getElementById('requestCollegeName').value.trim(),
      city: document.getElementById('requestCollegeCity').value.trim(),
      state: document.getElementById('requestCollegeState').value.trim(),
      universityName: document.getElementById('requestUniversityName').value.trim(),
    } : null,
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