// ═══════════════════════════════════════════════
//  LOGIN PAGE JAVASCRIPT
// ═══════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  generateParticles();
  setupFormListeners();
});

function setupFormListeners() {
  const form = document.getElementById('loginForm');
  const usnInput = document.getElementById('usn');

  form.addEventListener('submit', handleLogin);

  // Auto-uppercase USN
  usnInput.addEventListener('input', function () {
    const pos = this.selectionStart;
    this.value = this.value.toUpperCase();
    this.setSelectionRange(pos, pos);
    clearError('usn');
  });

  document.getElementById('dob').addEventListener('change', () => clearError('dob'));
}

async function handleLogin(e) {
  e.preventDefault();
  const usn = document.getElementById('usn').value.trim().toUpperCase();
  const dob = document.getElementById('dob').value;

  // Validate
  let valid = true;
  if (!usn) { showFieldError('usn', 'USN is required.'); valid = false; }
  else if (usn.length < 8) { showFieldError('usn', 'Please enter a valid USN.'); valid = false; }

  if (!dob) { showFieldError('dob', 'Date of Birth is required.'); valid = false; }

  if (!valid) return;

  setLoading(true);
  hideGlobalError();

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usn, dob })
    });
    const data = await res.json();

    if (data.success) {
      showSuccess(data.message || `Welcome, ${data.student.name}!`);
      setTimeout(() => { window.location.href = '/chatbot'; }, 800);
    } else {
      setLoading(false);
      showGlobalError(data.message || 'Login failed. Please check your credentials.');
      shakeCard();
    }
  } catch (err) {
    setLoading(false);
    showGlobalError('Connection error. Please try again.');
  }
}

function setLoading(loading) {
  const btn = document.getElementById('loginBtn');
  const textEl = btn.querySelector('.btn-text');
  const loaderEl = btn.querySelector('.btn-loader');
  btn.disabled = loading;
  textEl.style.display = loading ? 'none' : 'flex';
  loaderEl.style.display = loading ? 'flex' : 'none';
}

function showFieldError(field, msg) {
  document.getElementById(`${field}Error`).textContent = msg;
}
function clearError(field) {
  document.getElementById(`${field}Error`).textContent = '';
  hideGlobalError();
}
function showGlobalError(msg) {
  const el = document.getElementById('globalError');
  el.textContent = msg; el.classList.add('show');
}
function hideGlobalError() {
  document.getElementById('globalError').classList.remove('show');
}
function showSuccess(msg) {
  const btn = document.getElementById('loginBtn');
  btn.style.background = 'linear-gradient(135deg, #10b981, #0d9488)';
  btn.querySelector('.btn-text').innerHTML = `✓ ${msg}`;
  btn.querySelector('.btn-text').style.display = 'flex';
  btn.querySelector('.btn-loader').style.display = 'none';
}
function shakeCard() {
  const card = document.querySelector('.login-card');
  card.style.animation = 'none';
  card.offsetHeight; // reflow
  card.style.animation = 'shake 0.4s ease';
  setTimeout(() => card.style.animation = '', 400);
}

function clearField(fieldId) {
  document.getElementById(fieldId).value = '';
  clearError(fieldId);
}

function fillDemo(usn, dob) {
  document.getElementById('usn').value = usn;
  document.getElementById('dob').value = dob;
  hideGlobalError();
  ['usn', 'dob'].forEach(clearError);
  // Pulse effect
  document.querySelectorAll('.demo-item').forEach(el => el.style.borderColor = '');
  event.currentTarget.style.borderColor = 'var(--primary)';
  setTimeout(() => { event.currentTarget.style.borderColor = ''; }, 1500);
}

function generateParticles() {
  const container = document.getElementById('particles');
  if (!container) return;
  for (let i = 0; i < 20; i++) {
    const p = document.createElement('div');
    const size = Math.random() * 3 + 1;
    p.style.cssText = `
      position: absolute;
      width: ${size}px; height: ${size}px;
      border-radius: 50%;
      background: rgba(99,102,241,${Math.random() * 0.3 + 0.1});
      left: ${Math.random() * 100}%;
      top: ${Math.random() * 100}%;
      animation: particleFloat ${Math.random() * 10 + 10}s ease-in-out infinite;
      animation-delay: ${Math.random() * -20}s;
    `;
    container.appendChild(p);
  }
  // Inject keyframe
  const style = document.createElement('style');
  style.textContent = `
    @keyframes particleFloat {
      0%, 100% { transform: translateY(0) translateX(0); opacity: 0.3; }
      25% { transform: translateY(-30px) translateX(15px); opacity: 0.8; }
      50% { transform: translateY(-15px) translateX(-10px); opacity: 0.5; }
      75% { transform: translateY(-40px) translateX(5px); opacity: 0.9; }
    }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-8px); }
      40% { transform: translateX(8px); }
      60% { transform: translateX(-6px); }
      80% { transform: translateX(6px); }
    }
  `;
  document.head.appendChild(style);
}
