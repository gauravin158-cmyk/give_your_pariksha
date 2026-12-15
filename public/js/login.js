document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('loginForm');
  const identifierInput = document.getElementById('identifier');
  const passwordInput = document.getElementById('password');
  const errorAlert = document.getElementById('errorAlert');
  const lockoutBanner = document.getElementById('lockoutBanner');
  const lockoutCountdown = document.getElementById('lockoutCountdown');
  const loginBtn = document.getElementById('loginBtn');

  let countdownInterval = null;

  function startLockoutCountdown(remainingSeconds) {
    if (countdownInterval) clearInterval(countdownInterval);
    let secs = Math.max(0, Number(remainingSeconds) || 0);
    lockoutBanner.classList.remove('d-none');
    errorAlert.classList.add('d-none');

    const render = () => {
      lockoutCountdown.textContent = Pariksha.formatLockoutCountdown(secs);
      if (secs <= 0) {
        clearInterval(countdownInterval);
        lockoutBanner.classList.add('d-none');
      }
      secs -= 1;
    };
    render();
    countdownInterval = setInterval(render, 1000);
  }

  document.querySelectorAll('.demo-cred-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      identifierInput.value = btn.dataset.id;
      passwordInput.value = btn.dataset.pass;
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorAlert.classList.add('d-none');
    if (countdownInterval) {
      clearInterval(countdownInterval);
      lockoutBanner.classList.add('d-none');
    }

    const identifier = identifierInput.value.trim();
    const password = passwordInput.value;
    if (!identifier || !password) {
      errorAlert.textContent = 'Please enter both Email/SRN and password.';
      errorAlert.classList.remove('d-none');
      return;
    }

    loginBtn.disabled = true;
    try {
      const data = await Pariksha.apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      window.location.href = data.redirectTo || '/';
    } catch (err) {
      if (err.status === 423 && err.data?.locked) {
        startLockoutCountdown(err.data.remainingSeconds);
      } else {
        errorAlert.textContent = err.message;
        errorAlert.classList.remove('d-none');
      }
    } finally {
      loginBtn.disabled = false;
    }
  });
});
