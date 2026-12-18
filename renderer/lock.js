const subtitle = document.getElementById('subtitle');
const pw = document.getElementById('pw');
const pw2 = document.getElementById('pw2');
const errorEl = document.getElementById('error');
const unlockBtn = document.getElementById('unlock-btn');
const quitBtn = document.getElementById('quit-btn');

let mode = 'enter'; // 'enter' (password exists) or 'create' (first run)

async function init() {
  const { hasPassword } = await window.lock.getStatus();
  mode = hasPassword ? 'enter' : 'create';

  if (mode === 'create') {
    subtitle.textContent = 'Set a password to protect this app. You\'ll need it each launch.';
    pw.placeholder = 'New password';
    pw2.placeholder = 'Confirm password';
    pw2.style.display = 'block';
    unlockBtn.textContent = 'Set password';
  } else {
    subtitle.textContent = 'Enter your password to open the overlay.';
    pw.placeholder = 'Password';
    unlockBtn.textContent = 'Unlock';
  }
  pw.focus();
}

function showError(msg) {
  errorEl.textContent = msg;
}

async function submit() {
  const password = pw.value;
  if (!password) { showError('Enter a password.'); return; }

  if (mode === 'create') {
    if (password.length < 4) { showError('Use at least 4 characters.'); return; }
    if (password !== pw2.value) { showError('Passwords don\'t match.'); return; }
  }

  unlockBtn.disabled = true;
  const res = await window.lock.submit(mode, password);
  unlockBtn.disabled = false;

  if (!res.ok) {
    if (res.error === 'wrong') {
      showError('Wrong password.');
      pw.value = '';
      pw.focus();
    } else {
      showError('Something went wrong.');
    }
  }
  // On success the main process closes this window and opens the overlay.
}

unlockBtn.addEventListener('click', submit);
quitBtn.addEventListener('click', () => window.close());

// Enter submits; in create mode, Enter in the first field jumps to confirm.
pw.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (mode === 'create') { pw2.focus(); } else { submit(); }
});
pw2.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });

init();
