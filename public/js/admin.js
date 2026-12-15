document.addEventListener('DOMContentLoaded', () => {
  const userModal = new bootstrap.Modal(document.getElementById('userModal'));
  const resetPassModal = new bootstrap.Modal(document.getElementById('resetPassModal'));

  let usersCache = [];
  let lockoutsCache = [];
  let dbRowsCache = [];
  let dbColumnsCache = [];
  let activeDbTable = 'users';
  let lockoutTicker = null;

  document.getElementById('logoutBtn').addEventListener('click', () => Pariksha.logout());
  document.getElementById('refreshAdminBtn').addEventListener('click', () => loadAll());

  function renderUsersTable() {
    const roleFilter = document.getElementById('userRoleFilter').value;
    const search = document.getElementById('userSearchInput').value.trim().toLowerCase();

    const filtered = usersCache.filter((u) => {
      if (roleFilter !== 'ALL' && u.role_name !== roleFilter) return false;
      if (search) {
        const hay = `${u.name} ${u.email} ${u.srn || ''} ${u.division}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const body = document.getElementById('adminUsersBody');
    body.innerHTML = filtered
      .map(
        (u) => `
      <tr>
        <td>${u.user_id}</td>
        <td>
          <div class="fw-semibold">${Pariksha.escapeHtml(u.name)}</div>
          <div class="small text-muted">${Pariksha.escapeHtml(u.email)}</div>
        </td>
        <td><code>${Pariksha.escapeHtml(u.srn || '-')}</code></td>
        <td>${Pariksha.escapeHtml(u.division)}</td>
        <td><span class="badge ${u.role_name === 'Admin' ? 'bg-danger' : u.role_name === 'Faculty' ? 'bg-success' : 'bg-primary'}">${u.role_name}</span></td>
        <td>${Pariksha.statusBadge(u.account_status)}</td>
        <td><span class="badge ${u.failed_attempts > 0 ? 'bg-warning text-dark' : 'bg-light text-dark border'}">${u.failed_attempts}</span></td>
        <td class="text-nowrap">
          <button class="btn btn-outline-primary btn-sm edit-user-btn" data-id="${u.user_id}">Edit</button>
          <button class="btn btn-outline-warning btn-sm reset-pass-btn" data-id="${u.user_id}" data-name="${Pariksha.escapeHtml(u.name)}">Password</button>
          ${u.account_status === 'locked' && u.lockout_id ? `<button class="btn btn-outline-success btn-sm unlock-user-btn" data-lid="${u.lockout_id}">Unlock</button>` : ''}
          <button class="btn btn-outline-danger btn-sm del-user-btn" data-id="${u.user_id}" data-name="${Pariksha.escapeHtml(u.name)}">Remove</button>
        </td>
      </tr>`
      )
      .join('');

    body.querySelectorAll('.edit-user-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = usersCache.find((x) => x.user_id === Number(btn.dataset.id));
        if (!u) return;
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
    document.getElementById('userModalTitle').textContent = 'Add Student / Faculty / Admin';
    document.getElementById('editUserId').value = '';
    document.getElementById('userForm').reset();
    document.getElementById('uStatusWrap').classList.add('d-none');
    document.getElementById('uPassWrap').classList.remove('d-none');
    document.getElementById('uPassword').required = true;
    userModal.show();
  });

  document.getElementById('userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('editUserId').value;
    const payload = {
      name: document.getElementById('uName').value.trim(),
      email: document.getElementById('uEmail').value.trim(),
      srn: document.getElementById('uSrn').value.trim(),
      division: document.getElementById('uDivision').value.trim(),
      role_name: document.getElementById('uRole').value,
    };

    try {
      if (id) {
        payload.account_status = document.getElementById('uStatus').value;
        await Pariksha.apiFetch(`/api/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        Pariksha.showToast('User updated.', 'success');
      } else {
        payload.password = document.getElementById('uPassword').value;
        await Pariksha.apiFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) });
        Pariksha.showToast('User created.', 'success');
      }
      userModal.hide();
      loadAll();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  });

  document.getElementById('resetPassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('resetPassUserId').value;
    const newPassword = document.getElementById('resetNewPassword').value;
    try {
      const res = await Pariksha.apiFetch(`/api/admin/users/${id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      Pariksha.showToast(res.message, 'success');
      resetPassModal.hide();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  });

  function renderLockoutsTable() {
    const body = document.getElementById('adminLockoutsBody');
    if (!lockoutsCache.length) {
      body.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-3">No lockout records.</td></tr>';
      return;
    }
    body.innerHTML = lockoutsCache
      .map((l) => {
        const isActive = l.lockout_status === 'active' && l.remaining_seconds > 0;
        return `
        <tr>
          <td>
            <div class="fw-semibold">${Pariksha.escapeHtml(l.name)}</div>
            <div class="small text-muted">${Pariksha.escapeHtml(l.email)} (${Pariksha.escapeHtml(l.srn)})</div>
          </td>
          <td>${Pariksha.escapeHtml(l.role_name)}</td>
          <td class="small">${Pariksha.formatDateTime(l.locked_at)}</td>
          <td class="small">${Pariksha.formatDateTime(l.unlock_at)}</td>
          <td class="fw-semibold ${isActive ? 'text-danger' : 'text-muted'}">
            ${isActive ? Pariksha.formatLockoutCountdown(l.remaining_seconds) : 'Expired / Unlocked'}
          </td>
          <td>${Pariksha.statusBadge(l.lockout_status)}</td>
          <td>
            ${isActive ? `<button class="btn btn-sm btn-success unlock-lockout-btn" data-lid="${l.lockout_id}">Unlock Account</button>` : '-'}
          </td>
        </tr>`;
      })
      .join('');

    body.querySelectorAll('.unlock-lockout-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await Pariksha.apiFetch(`/api/admin/lockouts/${btn.dataset.lid}/unlock`, { method: 'POST' });
        Pariksha.showToast('Account unlocked.', 'success');
        loadAll();
      });
    });
  }

  function renderDbRows() {
    const search = document.getElementById('dbSearchInput').value.trim().toLowerCase();
    const head = document.getElementById('dbViewerHead');
    const body = document.getElementById('dbViewerBody');

    if (!dbColumnsCache.length) {
      head.innerHTML = '';
      body.innerHTML = '<tr><td class="text-muted text-center py-3">No columns</td></tr>';
      return;
    }

    head.innerHTML = `<tr>${dbColumnsCache.map((c) => `<th>${Pariksha.escapeHtml(c)}</th>`).join('')}</tr>`;
    const filtered = search
      ? dbRowsCache.filter((r) => JSON.stringify(r).toLowerCase().includes(search))
      : dbRowsCache;

    if (!filtered.length) {
      body.innerHTML = `<tr><td colspan="${dbColumnsCache.length}" class="text-center text-muted py-3">No matching records</td></tr>`;
      return;
    }

    body.innerHTML = filtered
      .map(
        (row) =>
          `<tr>${dbColumnsCache
            .map((c) => {
              let val = row[c];
              if (val !== null && typeof val === 'object') val = JSON.stringify(val);
              return `<td class="small" style="max-width: 260px; overflow-wrap: anywhere;">${Pariksha.escapeHtml(val === null || val === undefined ? 'NULL' : val)}</td>`;
            })
            .join('')}</tr>`
      )
      .join('');
  }

  document.getElementById('dbSearchInput').addEventListener('input', renderDbRows);

  async function loadDbTable(tableName) {
    activeDbTable = tableName;
    document.querySelectorAll('#dbTablesPills button').forEach((b) => {
      b.className = b.dataset.tbl === tableName ? 'btn btn-sm btn-primary fw-semibold' : 'btn btn-sm btn-outline-secondary';
    });
    const data = await Pariksha.apiFetch(`/api/admin/database/${tableName}`);
    dbColumnsCache = data.columns || [];
    dbRowsCache = data.rows || [];
    renderDbRows();
  }

  async function loadAll() {
    try {
      const [meData, dashData, usersData, secData, examsData, subData, dbSummary] = await Promise.all([
        Pariksha.apiFetch('/api/auth/me'),
        Pariksha.apiFetch('/api/admin/dashboard'),
        Pariksha.apiFetch('/api/admin/users'),
        Pariksha.apiFetch('/api/admin/security'),
        Pariksha.apiFetch('/api/faculty/exams'),
        Pariksha.apiFetch('/api/faculty/submissions'),
        Pariksha.apiFetch('/api/admin/database-summary'),
      ]);

      document.getElementById('adminName').textContent = meData.user.name;
      document.getElementById('adminMeta').textContent = `${meData.user.srn || 'ADM'} • ${meData.user.email}`;

      const s = dashData.summary;
      document.getElementById('kpiUsers').textContent = s.total_users;
      document.getElementById('kpiUserSub').textContent = `${s.total_students} Students • ${s.total_faculty} Faculty`;
      document.getElementById('kpiLockouts').textContent = s.active_lockouts;
      document.getElementById('kpiAttempts').textContent = s.total_login_attempts;
      document.getElementById('kpiAttemptsSub').textContent = `${s.successful_logins} Success`;
      document.getElementById('kpiFailed').textContent = s.failed_logins;
      document.getElementById('kpiExams').textContent = `${s.active_exams} / ${s.total_exams}`;
      document.getElementById('kpiMalpractice').textContent = s.total_malpractice;

      usersCache = usersData.users || [];
      renderUsersTable();

      lockoutsCache = secData.lockouts || [];
      renderLockoutsTable();
      if (lockoutTicker) clearInterval(lockoutTicker);
      lockoutTicker = setInterval(() => {
        let changed = false;
        for (const l of lockoutsCache) {
          if (l.lockout_status === 'active' && l.remaining_seconds > 0) {
            l.remaining_seconds -= 1;
            changed = true;
          }
        }
        if (changed) renderLockoutsTable();
      }, 1000);

      document.getElementById('adminPerUserFailedBody').innerHTML = (secData.perUserFailed || [])
        .map(
          (u) => `
        <tr>
          <td>
            <div class="fw-semibold">${Pariksha.escapeHtml(u.name)}</div>
            <div class="small text-muted">${Pariksha.escapeHtml(u.email)}</div>
          </td>
          <td>${Pariksha.statusBadge(u.account_status)}</td>
          <td><span class="badge bg-warning text-dark">${u.current_failed_streak}</span></td>
          <td class="text-danger fw-semibold">${u.total_failed_history}</td>
          <td class="text-success fw-semibold">${u.total_success_history}</td>
        </tr>`
        )
        .join('');

      document.getElementById('adminLoginHistoryBody').innerHTML = (secData.loginAttempts || [])
        .map(
          (la) => `
        <tr>
          <td class="small">${Pariksha.formatDateTime(la.attempt_time)}</td>
          <td class="small fw-semibold">${Pariksha.escapeHtml(la.identifier)}</td>
          <td>${Pariksha.statusBadge(la.status)}</td>
          <td class="small"><code>${Pariksha.escapeHtml(la.ip_address || '-')}</code></td>
          <td>${la.failed_attempt_count}</td>
          <td class="small text-muted">${Pariksha.escapeHtml(la.reason || '-')}</td>
        </tr>`
        )
        .join('');

      document.getElementById('adminExamMonitorBody').innerHTML = (secData.examMonitoring || [])
        .map(
          (ex) => `
        <tr>
          <td class="fw-semibold">${Pariksha.escapeHtml(ex.exam_name)}</td>
          <td>${Pariksha.escapeHtml(ex.subject)}</td>
          <td>${Pariksha.statusBadge(ex.status)}</td>
          <td><span class="badge bg-info text-dark">${ex.attending_now}</span></td>
          <td>${ex.attendance_count}</td>
          <td>${ex.submissions_count}</td>
          <td><span class="badge bg-danger">${ex.terminated_count}</span></td>
        </tr>`
        )
        .join('');

      document.getElementById('adminMalpracticeBody').innerHTML = (secData.malpractice || [])
        .map(
          (m) => `
        <tr>
          <td class="small">${Pariksha.formatDateTime(m.event_time)}</td>
          <td>${Pariksha.escapeHtml(m.student_name)} (${Pariksha.escapeHtml(m.srn)})</td>
          <td class="small">${Pariksha.escapeHtml(m.exam_name)}</td>
          <td><code>${Pariksha.escapeHtml(m.event_type)}</code></td>
          <td><span class="badge bg-warning text-dark">${m.warning_number}</span></td>
          <td class="small">${Pariksha.escapeHtml(m.action_taken)}</td>
        </tr>`
        )
        .join('');

      document.getElementById('adminAuditBody').innerHTML = (secData.auditLogs || [])
        .map(
          (a) => `
        <tr>
          <td class="small">${Pariksha.formatDateTime(a.timestamp)}</td>
          <td class="small">${Pariksha.escapeHtml(a.actor_name || 'System')}</td>
          <td><code>${Pariksha.escapeHtml(a.action)}</code></td>
          <td class="small">${Pariksha.escapeHtml(a.details || '-')}</td>
          <td class="small"><code>${Pariksha.escapeHtml(a.ip_address || '-')}</code></td>
        </tr>`
        )
        .join('');

      // Exams & Records
      document.getElementById('adminExamsBody').innerHTML = (examsData.exams || [])
        .map(
          (ex) => `
        <tr>
          <td class="fw-semibold">#${ex.exam_id} ${Pariksha.escapeHtml(ex.exam_name)}</td>
          <td>${Pariksha.escapeHtml(ex.subject)}</td>
          <td class="small">${Pariksha.formatDateTime(ex.start_time)} &rarr; ${Pariksha.formatDateTime(ex.end_time)}</td>
          <td>${Pariksha.escapeHtml(ex.assigned_division)}</td>
          <td>${Pariksha.statusBadge(ex.status)}</td>
          <td>
            <select class="form-select form-select-sm d-inline-block admin-exam-status" style="width:130px;" data-id="${ex.exam_id}">
              ${['draft', 'scheduled', 'active', 'completed', 'cancelled']
                .map((st) => `<option value="${st}" ${ex.status === st ? 'selected' : ''}>${st}</option>`)
                .join('')}
            </select>
          </td>
        </tr>`
        )
        .join('');

      document.querySelectorAll('.admin-exam-status').forEach((sel) => {
        sel.addEventListener('change', async (e) => {
          await Pariksha.apiFetch(`/api/faculty/exams/${e.target.dataset.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: e.target.value }),
          });
          Pariksha.showToast('Examination status updated.', 'success');
          loadAll();
        });
      });

      document.getElementById('adminResultsBody').innerHTML = (subData.submissions || [])
        .map(
          (r) => `
        <tr>
          <td>${Pariksha.escapeHtml(r.student_name)} (${Pariksha.escapeHtml(r.srn)})</td>
          <td>${Pariksha.escapeHtml(r.exam_name)}</td>
          <td>${Pariksha.statusBadge(r.attendance_status || 'Present')}</td>
          <td>${Pariksha.statusBadge(r.session_status)}</td>
          <td>${r.marks !== null ? `${r.marks}/${r.maximum_marks} (${r.percentage}%)` : '-'}</td>
          <td>${r.result_status ? Pariksha.statusBadge(r.result_status) : '-'}</td>
        </tr>`
        )
        .join('');

      // Database Viewer Pills
      const pills = document.getElementById('dbTablesPills');
      pills.innerHTML = (dbSummary.tables || [])
        .map(
          (t) => `<button type="button" class="btn btn-sm ${t.table === activeDbTable ? 'btn-primary fw-semibold' : 'btn-outline-secondary'}" data-tbl="${t.table}">
            ${Pariksha.escapeHtml(t.table)} <span class="badge bg-light text-dark ms-1">${t.count}</span>
          </button>`
        )
        .join('');
      pills.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => loadDbTable(b.dataset.tbl));
      });
      await loadDbTable(activeDbTable);
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  }

  loadAll();
});
