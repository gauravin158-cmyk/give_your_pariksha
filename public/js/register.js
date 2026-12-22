document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('registerForm');
  const alertBox = document.getElementById('regAlert');
  const regBtn = document.getElementById('regBtn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.classList.add('d-none');

    const pwd = document.getElementById('password').value;
    const pwdErr = Pariksha.validatePassword(pwd);
    if (pwdErr) {
      alertBox.className = 'alert alert-danger py-2 small';
      alertBox.textContent = pwdErr;
      alertBox.classList.remove('d-none');
      return;
    }

    regBtn.disabled = true;

    try {
      const data = await Pariksha.apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('name').value.trim(),
          email: document.getElementById('email').value.trim(),
          srn: document.getElementById('srn').value.trim(),
          division: document.getElementById('division').value,
          password: pwd,
        }),
      });
      alertBox.className = 'alert alert-success py-2 small';
      alertBox.innerHTML = `${Pariksha.escapeHtml(data.message)} <a href="/login" class="fw-bold">Log in now &rarr;</a>`;
      alertBox.classList.remove('d-none');
      form.reset();
    } catch (err) {
      alertBox.className = 'alert alert-danger py-2 small';
      alertBox.textContent = err.message;
      alertBox.classList.remove('d-none');
    } finally {
      regBtn.disabled = false;
    }
  });
});
