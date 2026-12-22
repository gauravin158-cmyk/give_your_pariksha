document.addEventListener('DOMContentLoaded', () => {
  let selectedExamId = null;
  let allExamsCache = [];
  let activeCourseFilter = 'ALL';
  const instrModal = new bootstrap.Modal(document.getElementById('instructionsModal'));

  document.getElementById('logoutBtn').addEventListener('click', () => Pariksha.logout());
  document.getElementById('refreshBtn').addEventListener('click', () => loadDashboard());
  document.getElementById('notifBellBtn').addEventListener('click', () => {
    bootstrap.Tab.getOrCreateInstance(document.getElementById('notifTabBtn')).show();
  });

  document.querySelectorAll('#courseFilterGroup button').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCourseFilter = btn.dataset.course;
      document.querySelectorAll('#courseFilterGroup button').forEach((b) => {
        b.className = b.dataset.course === activeCourseFilter ? 'btn btn-primary active' : 'btn btn-outline-primary';
      });
      renderExamsTable();
    });
  });

  document.getElementById('markAllReadBtn').addEventListener('click', async () => {
    try {
      await Pariksha.apiFetch('/api/student/notifications/read', { method: 'POST' });
      Pariksha.showToast('All notifications marked as read.', 'success');
      loadDashboard();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  });

  document.getElementById('confirmStartExamBtn').addEventListener('click', async () => {
    if (!selectedExamId) return;
    const btn = document.getElementById('confirmStartExamBtn');
    const errBox = document.getElementById('instrError');
    errBox.classList.add('d-none');
    btn.disabled = true;

    try {
      await Pariksha.apiFetch(`/api/student/exams/${selectedExamId}/start`, { method: 'POST' });
      window.location.href = `/exam/${selectedExamId}`;
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('d-none');
      btn.disabled = false;
    }
  });

  async function openInstructions(examId) {
    selectedExamId = examId;
    const errBox = document.getElementById('instrError');
    errBox.classList.add('d-none');
    try {
      const data = await Pariksha.apiFetch(`/api/student/exams/${examId}/instructions`);
      const ex = data.exam;
      document.getElementById('instrExamTitle').textContent = ex.exam_name;
      document.getElementById('instrSubject').textContent = ex.subject;
      document.getElementById('instrDuration').textContent = ex.duration;
      document.getElementById('instrMarks').textContent = ex.maximum_marks;
      document.getElementById('instrBody').textContent = ex.instructions;
      document.getElementById('instrCameraRule').textContent = ex.camera_monitoring_enabled
        ? 'Camera monitoring is enabled for this exam and will request webcam permission.'
        : 'Camera monitoring is currently disabled for this exam.';

      const startBtn = document.getElementById('confirmStartExamBtn');
      if (data.session && data.session.status === 'in_progress') {
        startBtn.innerHTML = '<i class="bi bi-arrow-right-circle-fill me-1"></i>Resume Coding Exam';
        startBtn.disabled = false;
      } else if (data.windowOpen && !data.session) {
        startBtn.innerHTML = '<i class="bi bi-code-square me-1"></i>Start Coding Exam';
        startBtn.disabled = false;
      } else {
        startBtn.innerHTML = 'Blocked Until Exam Starts';
        startBtn.disabled = true;
        errBox.textContent = data.blockedReason || 'Exam access is blocked until the examination is started.';
        errBox.classList.remove('d-none');
      }
      instrModal.show();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  }

  function renderExamsTable() {
    const exams = allExamsCache.filter((ex) => activeCourseFilter === 'ALL' || ex.subject === activeCourseFilter);
    const examsTbody = document.getElementById('examsTableBody');
    if (exams.length === 0) {
      examsTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">No assessments found for this filter.</td></tr>';
      return;
    }

    examsTbody.innerHTML = exams
      .map((ex) => {
        let actionHtml = '';
        if (ex.session_status === 'in_progress') {
          actionHtml = `<button class="btn btn-sm btn-warning fw-semibold start-exam-btn" data-id="${ex.exam_id}">Resume Coding</button>`;
        } else if (ex.session_status) {
          actionHtml = `<span class="text-muted small">Already ${Pariksha.escapeHtml(ex.session_status)}</span>`;
        } else if (ex.window_open) {
          actionHtml = `<button class="btn btn-sm btn-success fw-semibold start-exam-btn" data-id="${ex.exam_id}">Solve in C/C++</button>`;
        } else if (ex.status !== 'active' || new Date(ex.start_time).getTime() > Date.now()) {
          actionHtml = `<span class="badge bg-danger bg-opacity-75"><i class="bi bi-lock-fill me-1"></i>Blocked Until Started</span>`;
        } else {
          actionHtml = `<span class="text-muted small">Window Closed</span>`;
        }

        const coursePill = ex.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa';

        return `
          <tr>
            <td>
              <div class="fw-semibold">${Pariksha.escapeHtml(ex.exam_name)}</div>
              <div class="text-muted small">${ex.question_count} C/C++ coding problems &bull; Div: ${Pariksha.escapeHtml(ex.assigned_division)}</div>
            </td>
            <td><span class="badge ${coursePill}">${Pariksha.escapeHtml(ex.subject)}</span></td>
            <td class="small">
              <div><strong>Start:</strong> ${Pariksha.formatDateTime(ex.start_time)}</div>
              <div><strong>End:</strong> ${Pariksha.formatDateTime(ex.end_time)}</div>
            </td>
            <td>${ex.duration} mins</td>
            <td>${ex.maximum_marks}</td>
            <td>${ex.session_status ? Pariksha.statusBadge(ex.session_status) : Pariksha.statusBadge(ex.status)}</td>
            <td>${actionHtml}</td>
          </tr>`;
      })
      .join('');

    examsTbody.querySelectorAll('.start-exam-btn').forEach((btn) => {
      btn.addEventListener('click', () => openInstructions(btn.dataset.id));
    });
  }

  async function loadDashboard() {
    try {
      const [meData, dash] = await Promise.all([
        Pariksha.apiFetch('/api/auth/me'),
        Pariksha.apiFetch('/api/student/dashboard'),
      ]);

      const u = meData.user;
      document.getElementById('studentName').textContent = u.name;
      document.getElementById('studentMeta').textContent = `${u.srn || ''} • ${u.division}`;

      allExamsCache = dash.exams || [];
      const results = dash.results || [];
      const attendance = dash.attendance || [];
      const notifs = dash.notifications || [];

      const liveExams = allExamsCache.filter((e) => e.window_open && (!e.session_status || e.session_status === 'in_progress'));
      document.getElementById('kpiTotalExams').textContent = allExamsCache.length;
      document.getElementById('kpiLiveExams').textContent = liveExams.length;
      document.getElementById('kpiAttended').textContent = attendance.filter((a) => a.status === 'Present').length;

      const evaluated = results.filter((r) => r.result_status !== 'pending');
      const avgPct = evaluated.length
        ? (evaluated.reduce((acc, r) => acc + Number(r.percentage || 0), 0) / evaluated.length).toFixed(1)
        : '0';
      document.getElementById('kpiAvgScore').textContent = `${avgPct}%`;

      // Live Spotlight Cards
      const spotSec = document.getElementById('liveSpotlightSection');
      const spotCards = document.getElementById('liveSpotlightCards');
      if (liveExams.length > 0) {
        spotSec.classList.remove('d-none');
        spotCards.innerHTML = liveExams
          .map(
            (ex) => `
          <div class="col-md-6">
            <div class="card card-panel border-success p-3 h-100">
              <div class="d-flex justify-content-between align-items-start mb-2">
                <span class="badge ${ex.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'}">${Pariksha.escapeHtml(ex.subject)}</span>
                <span class="badge bg-success">${ex.session_status === 'in_progress' ? 'In Progress' : 'Live Open Now'}</span>
              </div>
              <h3 class="h6 fw-bold mb-1">${Pariksha.escapeHtml(ex.exam_name)}</h3>
              <p class="small text-muted mb-3">${ex.question_count} C/C++ Coding Problems &bull; ${ex.duration} mins &bull; ${ex.maximum_marks} marks</p>
              <button class="btn btn-success btn-sm fw-semibold mt-auto start-exam-btn" data-id="${ex.exam_id}">
                <i class="bi bi-play-fill me-1"></i>${ex.session_status === 'in_progress' ? 'Resume Coding Assessment' : 'Read Rules & Start Coding'}
              </button>
            </div>
          </div>`
          )
          .join('');
        spotCards.querySelectorAll('.start-exam-btn').forEach((btn) => {
          btn.addEventListener('click', () => openInstructions(btn.dataset.id));
        });
      } else {
        spotSec.classList.add('d-none');
      }

      const unread = notifs.filter((n) => !n.read_status).length;
      const badge = document.getElementById('unreadBadge');
      if (unread > 0) {
        badge.textContent = unread;
        badge.classList.remove('d-none');
      } else {
        badge.classList.add('d-none');
      }

      renderExamsTable();

      // Render Results
      const resTbody = document.getElementById('resultsTableBody');
      if (results.length === 0) {
        resTbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No examination results yet.</td></tr>';
      } else {
        resTbody.innerHTML = results
          .map(
            (r) => `
          <tr>
            <td class="fw-semibold">${Pariksha.escapeHtml(r.exam_name)}</td>
            <td><span class="badge ${r.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'}">${Pariksha.escapeHtml(r.subject)}</span></td>
            <td>${Pariksha.formatDate(r.exam_date)}</td>
            <td><strong>${r.marks}</strong> / ${r.maximum_marks}</td>
            <td>${r.percentage}%</td>
            <td>${r.questions_passed} / ${r.total_questions}</td>
            <td>${Pariksha.statusBadge(r.attendance_status || 'Present')}</td>
            <td>${Pariksha.statusBadge(r.result_status)}</td>
          </tr>`
          )
          .join('');
      }

      // Render Attendance
      const attTbody = document.getElementById('attendanceTableBody');
      if (attendance.length === 0) {
        attTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">No attendance records yet.</td></tr>';
      } else {
        attTbody.innerHTML = attendance
          .map(
            (a) => `
          <tr>
            <td class="fw-semibold">${Pariksha.escapeHtml(a.exam_name)}</td>
            <td><span class="badge ${a.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'}">${Pariksha.escapeHtml(a.subject)}</span></td>
            <td>${Pariksha.formatDate(a.exam_date)}</td>
            <td>${Pariksha.statusBadge(a.status)}</td>
            <td class="small">${Pariksha.formatDateTime(a.start_time || a.marked_at)}</td>
            <td class="small">${Pariksha.formatDateTime(a.end_time)}</td>
            <td>${Pariksha.statusBadge(a.session_status || 'recorded')}</td>
          </tr>`
          )
          .join('');
      }

      // Render Notifications
      const notifList = document.getElementById('notificationsList');
      if (notifs.length === 0) {
        notifList.innerHTML = '<div class="text-center text-muted py-4">No notifications.</div>';
      } else {
        notifList.innerHTML = notifs
          .map(
            (n) => `
          <div class="list-group-item d-flex justify-content-between align-items-start ${n.read_status ? '' : 'bg-primary bg-opacity-10'}">
            <div>
              <span class="badge bg-secondary me-2">${Pariksha.escapeHtml(n.notification_type)}</span>
              <span class="${n.read_status ? 'text-muted' : 'fw-semibold'}">${Pariksha.escapeHtml(n.message)}</span>
            </div>
            <small class="text-muted ms-3 text-nowrap">${Pariksha.formatDateTime(n.created_at)}</small>
          </div>`
          )
          .join('');
      }
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  }

  loadDashboard();
});
