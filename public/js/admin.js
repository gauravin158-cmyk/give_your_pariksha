document.addEventListener('DOMContentLoaded', () => {
  const userModal = new bootstrap.Modal(document.getElementById('userModal'));
  const resetPassModal = new bootstrap.Modal(document.getElementById('resetPassModal'));

  let usersCache = [];

  document.getElementById('logoutBtn').addEventListener('click', () => Pariksha.logout());
  document.getElementById('refreshAdminBtn').addEventListener('click', () => loadAll());

  function renderUsersTable() {
    const roleFilter = document.getElementById('userRoleFilter').value;
    const search = document.getElementById('userSearchInput').value.trim().toLowerCase();

    const filtered = usersCache.filter((u) => {
      if (roleFilter !== 'ALL' && u.role_name !== roleFilter) return false;
      if (search) {
        const hay = `${u.name} ${u.email} ${u.srn || ''} ${u.division || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const body = document.getElementById('adminUsersBody');
    if (filtered.length === 0) {
      body.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-3">No matching users found.</td></tr>';
      return;
    }

    body.innerHTML = filtered
      .map(
        (u) => `
      <tr>
        <td>${u.user_id}</td>
        <td>
          <div class="fw-semibold">${Pariksha.escapeHtml(u.name)}</div>
          <div class="small text-muted">${Pariksha.escapeHtml(u.email)}</div>
        </td>
        <td>${Pariksha.escapeHtml(u.srn || '-')}</td>
        <td>${Pariksha.escapeHtml(u.division || '-')}</td>
        <td>${Pariksha.escapeHtml(u.role_name)}</td>
        <td>${Pariksha.statusBadge(u.account_status)}</td>
        <td>${u.failed_attempts}</td>
        <td class="text-nowrap">
          <button class="btn btn-outline-primary btn-sm edit-user-btn" data-id="${u.user_id}">Edit Role</button>
          <button class="btn btn-outline-secondary btn-sm reset-pass-btn" data-id="${u.user_id}" data-name="${Pariksha.escapeHtml(u.name)}">Reset Password</button>
          ${
            u.account_status === 'locked' && u.lockout_id
              ? `<button class="btn btn-outline-success btn-sm unlock-user-btn" data-lid="${u.lockout_id}">Unlock</button>`
              : `<button class="btn btn-outline-secondary btn-sm toggle-status-btn" data-id="${u.user_id}" data-status="${u.account_status}">${u.account_status === 'active' ? 'Deactivate' : 'Activate'}</button>`
          }
          <button class="btn btn-outline-danger btn-sm del-user-btn" data-id="${u.user_id}" data-name="${Pariksha.escapeHtml(u.name)}">Remove</button>
        </td>
      </tr>`
      )
      .join('');

    body.querySelectorAll('.edit-user-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = usersCache.find((x) => x.user_id === Number(btn.dataset.id));
        if (!u) return;
        document.getElementById('userFormError').classList.add('d-none');
        document.getElementById('userModalTitle').textContent = `Edit User #${u.user_id}`;
        document.getElementById('editUserId').value = u.user_id;
        document.getElementById('uName').value = u.name;
        document.getElementById('uEmail').value = u.email;
        document.getElementById('uSrn').value = u.srn || '';
        document.getElementById('uDivision').value = u.division || '';
        document.getElementById('uRole').value = u.role_name;
        document.getElementById('uStatus').value = u.account_status === 'inactive' ? 'inactive' : 'active';
        document.getElementById('uStatusWrap').classList.remove('d-none');
        document.getElementById('uPassWrap').classList.add('d-none');
        document.getElementById('uPassword').required = false;
        userModal.show();
      });
    });

    body.querySelectorAll('.reset-pass-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('resetPassError').classList.add('d-none');
        document.getElementById('resetPassUserId').value = btn.dataset.id;
        document.getElementById('resetPassUserLabel').textContent = `Set new password for ${btn.dataset.name}`;
        document.getElementById('resetNewPassword').value = '';
        resetPassModal.show();
      });
    });

    body.querySelectorAll('.unlock-user-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await Pariksha.apiFetch(`/api/admin/lockouts/${btn.dataset.lid}/unlock`, { method: 'POST' });
        Pariksha.showToast('Account unlocked.', 'success');
        loadAll();
      });
    });

    body.querySelectorAll('.toggle-status-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.status === 'active' ? 'inactive' : 'active';
        await Pariksha.apiFetch(`/api/admin/users/${btn.dataset.id}`, {
          method: 'PUT',
          body: JSON.stringify({ account_status: nextStatus }),
        });
        Pariksha.showToast(`Account ${nextStatus === 'active' ? 'activated' : 'deactivated'}.`, 'success');
        loadAll();
      });
    });

    body.querySelectorAll('.del-user-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm(`Remove user "${btn.dataset.name}" permanently?`)) return;
        try {
          await Pariksha.apiFetch(`/api/admin/users/${btn.dataset.id}`, { method: 'DELETE' });
          Pariksha.showToast('User removed.', 'info');
          loadAll();
        } catch (err) {
          Pariksha.showToast(err.message, 'danger');
        }
      });
    });
  }

  document.getElementById('userRoleFilter').addEventListener('change', renderUsersTable);
  document.getElementById('userSearchInput').addEventListener('input', renderUsersTable);

  document.getElementById('addUserBtn').addEventListener('click', () => {
    document.getElementById('userFormError').classList.add('d-none');
    document.getElementById('userModalTitle').textContent = 'Add User';
    document.getElementById('editUserId').value = '';
    document.getElementById('userForm').reset();
    document.getElementById('uStatusWrap').classList.add('d-none');
    document.getElementById('uPassWrap').classList.remove('d-none');
    document.getElementById('uPassword').required = true;
    userModal.show();
  });

  document.getElementById('userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('userFormError');
    errEl.classList.add('d-none');

    const id = document.getElementById('editUserId').value;
    const payload = {
      name: document.getElementById('uName').value.trim(),
      email: document.getElementById('uEmail').value.trim(),
      srn: document.getElementById('uSrn').value.trim(),
      division: document.getElementById('uDivision').value.trim(),
      role_name: document.getElementById('uRole').value,
    };

    if (!id) {
      const pwd = document.getElementById('uPassword').value;
      const pwdErr = Pariksha.validatePassword(pwd);
      if (pwdErr) {
        errEl.textContent = pwdErr;
        errEl.classList.remove('d-none');
        return;
      }
      payload.password = pwd;
    }

    try {
      if (id) {
        payload.account_status = document.getElementById('uStatus').value;
        await Pariksha.apiFetch(`/api/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        Pariksha.showToast('User updated.', 'success');
      } else {
        await Pariksha.apiFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) });
        Pariksha.showToast('User created.', 'success');
      }
      userModal.hide();
      loadAll();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('d-none');
    }
  });

  document.getElementById('resetPassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('resetPassError');
    errEl.classList.add('d-none');
    const id = document.getElementById('resetPassUserId').value;
    const newPassword = document.getElementById('resetNewPassword').value;
    const pwdErr = Pariksha.validatePassword(newPassword);
    if (pwdErr) {
      errEl.textContent = pwdErr;
      errEl.classList.remove('d-none');
      return;
    }
    try {
      const res = await Pariksha.apiFetch(`/api/admin/users/${id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      Pariksha.showToast(res.message, 'success');
      resetPassModal.hide();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('d-none');
    }
  });

  async function loadAll() {
    try {
      const [meData, dashData, usersData] = await Promise.all([
        Pariksha.apiFetch('/api/auth/me'),
        Pariksha.apiFetch('/api/admin/dashboard'),
        Pariksha.apiFetch('/api/admin/users'),
      ]);

      document.getElementById('adminName').textContent = meData.user.name;
      document.getElementById('adminMeta').textContent = `${meData.user.srn || 'ADM'} | ${meData.user.email}`;

      const s = dashData.summary;
      document.getElementById('kpiUsers').textContent = s.total_users;
      document.getElementById('kpiUserSub').textContent = `${s.total_students} Students, ${s.total_faculty} Faculty`;
      document.getElementById('kpiLockouts').textContent = s.active_lockouts;
      document.getElementById('kpiAttempts').textContent = s.total_login_attempts;
      document.getElementById('kpiAttemptsSub').textContent = `${s.successful_logins} Successful`;
      document.getElementById('kpiFailed').textContent = s.failed_logins;
      document.getElementById('kpiExams').textContent = `${s.active_exams} / ${s.total_exams}`;
      document.getElementById('kpiMalpractice').textContent = s.total_malpractice;

      usersCache = usersData.users || [];
      renderUsersTable();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  }

  loadAll();
});
