window.Pariksha = {
  validatePassword(password) {
    const pwd = String(password ?? '');
    if (pwd.length !== 8) {
      return 'Password must be exactly 8 characters long.';
    }
    if (!/^[A-Za-z0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]{8}$/.test(pwd)) {
      return 'Password may contain only alphanumeric (A-Z, a-z, 0-9) and special characters (no spaces).';
    }
    if (!/[A-Za-z]/.test(pwd) || !/[0-9]/.test(pwd) || !/[^A-Za-z0-9]/.test(pwd)) {
      return 'Password must include letters, numbers, and at least one special character (exactly 8 characters).';
    }
    return null;
  },

  async apiFetch(url, options = {}) {
    const opts = {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    };
    const res = await fetch(url, opts);
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },

  escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  formatDateTime(val) {
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  },

  formatDate(val) {
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
  },

  formatLockoutCountdown(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(s / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    const seconds = s % 60;
    return `${hours} hours ${minutes} minutes ${seconds} seconds`;
  },

  formatExamTimer(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  },

  statusBadge(status) {
    const map = {
      active: 'bg-success',
      scheduled: 'bg-primary',
      completed: 'bg-secondary',
      draft: 'bg-light text-dark border',
      cancelled: 'bg-dark',
      in_progress: 'bg-info text-dark',
      submitted: 'bg-primary',
      auto_submitted: 'bg-warning text-dark',
      evaluated: 'bg-success',
      terminated: 'bg-danger',
      pass: 'bg-success',
      fail: 'bg-danger',
      pending: 'bg-warning text-dark',
      published: 'bg-success',
      Present: 'bg-success',
      Absent: 'bg-danger',
      locked: 'bg-danger',
      inactive: 'bg-secondary',
      success: 'bg-success',
      failed: 'bg-danger',
      locked_blocked: 'bg-warning text-dark',
    };
    const cls = map[status] || 'bg-secondary';
    return `<span class="badge ${cls}">${this.escapeHtml(status)}</span>`;
  },

  async logout() {
    try {
      await this.apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    window.location.href = '/login';
  },

  showToast(message, type = 'primary') {
    let container = document.getElementById('parikshaToastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'parikshaToastContainer';
      container.className = 'toast-container position-fixed bottom-0 end-0 p-3';
      container.style.zIndex = '1090';
      document.body.appendChild(container);
    }
    const toastEl = document.createElement('div');
    toastEl.className = `toast align-items-center text-bg-${type} border-0 show mb-2`;
    toastEl.setAttribute('role', 'alert');
    toastEl.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">${this.escapeHtml(message)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" aria-label="Close"></button>
      </div>
    `;
    toastEl.querySelector('button').addEventListener('click', () => toastEl.remove());
    container.appendChild(toastEl);
    setTimeout(() => toastEl.remove(), 4500);
  },
};
