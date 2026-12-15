document.addEventListener('DOMContentLoaded', () => {
  const examModal = new bootstrap.Modal(document.getElementById('examModal'));
  const questionsModal = new bootstrap.Modal(document.getElementById('questionsModal'));
  const evaluateModal = new bootstrap.Modal(document.getElementById('evaluateModal'));

  let activeExamIdForQ = null;
  let activeSessionIdForEval = null;
  let examsCache = [];

  document.getElementById('logoutBtn').addEventListener('click', () => Pariksha.logout());

  function toLocalInput(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  }

  document.getElementById('newExamBtn').addEventListener('click', () => {
    document.getElementById('examModalTitle').textContent = 'Create Examination';
    document.getElementById('editExamId').value = '';
    document.getElementById('examForm').reset();
    const today = new Date();
    document.getElementById('exDate').value = today.toISOString().slice(0, 10);
    document.getElementById('exStart').value = toLocalInput(today.toISOString());
    document.getElementById('exEnd').value = toLocalInput(new Date(today.getTime() + 2 * 3600000).toISOString());
    examModal.show();
  });

  document.getElementById('examForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('editExamId').value;
    const payload = {
      exam_name: document.getElementById('exName').value.trim(),
      subject: document.getElementById('exSubject').value.trim(),
      exam_date: document.getElementById('exDate').value,
      start_time: new Date(document.getElementById('exStart').value).toISOString(),
      end_time: new Date(document.getElementById('exEnd').value).toISOString(),
      duration: Number(document.getElementById('exDuration').value),
      maximum_marks: Number(document.getElementById('exMaxMarks').value),
      assigned_division: document.getElementById('exDivision').value,
      status: document.getElementById('exStatus').value,
      instructions: document.getElementById('exInstructions').value.trim(),
      copy_paste_restricted: document.getElementById('exCopyPaste').checked,
      camera_monitoring_enabled: document.getElementById('exCamera').checked,
    };

    try {
      if (id) {
        await Pariksha.apiFetch(`/api/faculty/exams/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        Pariksha.showToast('Examination updated.', 'success');
      } else {
        await Pariksha.apiFetch('/api/faculty/exams', { method: 'POST', body: JSON.stringify(payload) });
        Pariksha.showToast('Examination created and students notified.', 'success');
      }
      examModal.hide();
      loadAll();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  });

  // Questions Management
  document.getElementById('qType').addEventListener('change', (e) => {
    document.getElementById('qOptionsRow').style.display = e.target.value === 'mcq' ? 'block' : 'none';
  });

  document.getElementById('cancelEditQBtn').addEventListener('click', () => {
    document.getElementById('qEditId').value = '';
    document.getElementById('questionForm').reset();
    document.getElementById('saveQBtn').textContent = 'Add Question';
    document.getElementById('cancelEditQBtn').classList.add('d-none');
  });

  document.getElementById('questionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editQId = document.getElementById('qEditId').value;
    const type = document.getElementById('qType').value;
    const payload = {
      question_text: document.getElementById('qText').value.trim(),
      question_type: type,
      marks: Number(document.getElementById('qMarks').value),
      correct_answer: document.getElementById('qCorrect').value.trim(),
      options: type === 'mcq' ? document.getElementById('qOptions').value.split(',').map((s) => s.trim()).filter(Boolean) : null,
    };

    try {
      if (editQId) {
        await Pariksha.apiFetch(`/api/faculty/questions/${editQId}`, { method: 'PUT', body: JSON.stringify(payload) });
        Pariksha.showToast('Question updated.', 'success');
      } else {
        await Pariksha.apiFetch(`/api/faculty/exams/${activeExamIdForQ}/questions`, { method: 'POST', body: JSON.stringify(payload) });
        Pariksha.showToast('Question added to examination.', 'success');
      }
      document.getElementById('qEditId').value = '';
      document.getElementById('questionForm').reset();
      document.getElementById('saveQBtn').textContent = 'Add Question';
      document.getElementById('cancelEditQBtn').classList.add('d-none');
      loadExamQuestions(activeExamIdForQ);
      loadAll();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  });

  async function loadExamQuestions(examId) {
    const data = await Pariksha.apiFetch(`/api/faculty/exams/${examId}/questions`);
    const body = document.getElementById('examQuestionsBody');
    if (!data.questions.length) {
      body.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">No questions added yet.</td></tr>';
      return;
    }
    body.innerHTML = data.questions
      .map(
        (q, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>
          <div class="fw-semibold">${Pariksha.escapeHtml(q.question_text)}</div>
          ${Array.isArray(q.options) ? `<div class="small text-muted">Options: ${q.options.map((o) => Pariksha.escapeHtml(o)).join(' | ')}</div>` : ''}
        </td>
        <td><span class="badge bg-secondary">${Pariksha.escapeHtml(q.question_type)}</span></td>
        <td>${q.marks}</td>
        <td class="small">${Pariksha.escapeHtml(q.correct_answer || '-')}</td>
        <td class="text-nowrap">
          <button class="btn btn-outline-primary btn-sm edit-q-btn" data-id="${q.question_id}">Edit</button>
          <button class="btn btn-outline-danger btn-sm del-q-btn" data-id="${q.question_id}">Delete</button>
        </td>
      </tr>`
      )
      .join('');

    body.querySelectorAll('.edit-q-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = data.questions.find((x) => x.question_id === Number(btn.dataset.id));
        if (!q) return;
        document.getElementById('qEditId').value = q.question_id;
        document.getElementById('qText').value = q.question_text;
        document.getElementById('qType').value = q.question_type;
        document.getElementById('qMarks').value = q.marks;
        document.getElementById('qCorrect').value = q.correct_answer || '';
        document.getElementById('qOptions').value = Array.isArray(q.options) ? q.options.join(', ') : '';
        document.getElementById('qOptionsRow').style.display = q.question_type === 'mcq' ? 'block' : 'none';
        document.getElementById('saveQBtn').textContent = 'Update Question';
        document.getElementById('cancelEditQBtn').classList.remove('d-none');
      });
    });

    body.querySelectorAll('.del-q-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remove this question from the examination?')) return;
        await Pariksha.apiFetch(`/api/faculty/exams/${examId}/questions/${btn.dataset.id}`, { method: 'DELETE' });
        loadExamQuestions(examId);
        loadAll();
      });
    });
  }

  async function openEvaluate(sessionId) {
    activeSessionIdForEval = sessionId;
    const data = await Pariksha.apiFetch(`/api/faculty/sessions/${sessionId}/answers`);
    const s = data.session;
    document.getElementById('evalStudentInfo').innerHTML = `
      <strong>Student:</strong> ${Pariksha.escapeHtml(s.student_name)} (${Pariksha.escapeHtml(s.srn)}) &bull;
      <strong>Exam:</strong> ${Pariksha.escapeHtml(s.exam_name)} &bull;
      <strong>Session:</strong> ${Pariksha.statusBadge(s.status)} &bull;
      <strong>Tab Switches:</strong> ${s.tab_switch_count}
    `;
    const container = document.getElementById('evalQuestionsContainer');
    container.innerHTML = data.questionsAndAnswers
      .map(
        (qa, idx) => `
      <div class="border rounded p-3">
        <div class="d-flex justify-content-between mb-1">
          <strong>Q${idx + 1}: ${Pariksha.escapeHtml(qa.question_text)}</strong>
          <span class="badge bg-light text-dark border">Max: ${qa.max_marks}</span>
        </div>
        <div class="small text-muted mb-2">Expected: ${Pariksha.escapeHtml(qa.correct_answer || 'Manual evaluation')}</div>
        <div class="p-2 bg-light rounded mb-2"><strong>Student Answer:</strong> ${Pariksha.escapeHtml(qa.answer || '(No answer submitted)')}</div>
        <div class="d-flex align-items-center gap-2">
          <label class="small fw-semibold mb-0">Marks Awarded:</label>
          <input type="number" class="form-control form-control-sm eval-mark-input" style="width: 100px;"
            data-qid="${qa.question_id}" min="0" max="${qa.max_marks}" step="0.5"
            value="${qa.marks_awarded !== null && qa.marks_awarded !== undefined ? qa.marks_awarded : 0}">
        </div>
      </div>`
      )
      .join('');
    evaluateModal.show();
  }

  document.getElementById('saveEvalBtn').addEventListener('click', async () => {
    const grades = Array.from(document.querySelectorAll('.eval-mark-input')).map((inp) => ({
      question_id: Number(inp.dataset.qid),
      marks_awarded: Number(inp.value || 0),
    }));
    try {
      const res = await Pariksha.apiFetch(`/api/faculty/sessions/${activeSessionIdForEval}/evaluate`, {
        method: 'POST',
        body: JSON.stringify({ grades }),
      });
      Pariksha.showToast(`Evaluated: ${res.totalMarks} marks (${res.percentage}%)`, 'success');
      evaluateModal.hide();
      loadSubmissions();
      loadAll();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  });

  async function loadSubmissions() {
    const examId = document.getElementById('filterExamSub').value;
    const url = examId ? `/api/faculty/submissions?examId=${examId}` : '/api/faculty/submissions';
    const data = await Pariksha.apiFetch(url);
    const body = document.getElementById('facSubmissionsBody');
    if (!data.submissions.length) {
      body.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No student submissions found.</td></tr>';
      return;
    }
    body.innerHTML = data.submissions
      .map(
        (s) => `
      <tr>
        <td>
          <div class="fw-semibold">${Pariksha.escapeHtml(s.student_name)}</div>
          <div class="small text-muted">${Pariksha.escapeHtml(s.srn)} • ${Pariksha.escapeHtml(s.division)}</div>
        </td>
        <td>${Pariksha.escapeHtml(s.exam_name)}</td>
        <td>${Pariksha.statusBadge(s.attendance_status || 'Present')}</td>
        <td>${Pariksha.statusBadge(s.session_status)}</td>
        <td><span class="badge ${s.tab_switch_count >= 4 ? 'bg-danger' : s.tab_switch_count > 0 ? 'bg-warning text-dark' : 'bg-light text-dark border'}">${s.tab_switch_count}</span></td>
        <td>${s.marks !== null ? `<strong>${s.marks}</strong>/${s.maximum_marks} (${s.percentage}%)` : '-'}</td>
        <td>${s.result_status ? Pariksha.statusBadge(s.result_status) : '-'}</td>
        <td><button class="btn btn-sm btn-outline-primary eval-btn" data-sid="${s.session_id}">Evaluate / View</button></td>
      </tr>`
      )
      .join('');

    body.querySelectorAll('.eval-btn').forEach((btn) => {
      btn.addEventListener('click', () => openEvaluate(btn.dataset.sid));
    });
  }

  document.getElementById('filterExamSub').addEventListener('change', loadSubmissions);

  async function loadAll() {
    try {
      const [meData, dashData, examsData, malData, studentsData, reportsData] = await Promise.all([
        Pariksha.apiFetch('/api/auth/me'),
        Pariksha.apiFetch('/api/faculty/dashboard'),
        Pariksha.apiFetch('/api/faculty/exams'),
        Pariksha.apiFetch('/api/faculty/malpractice'),
        Pariksha.apiFetch('/api/faculty/students'),
        Pariksha.apiFetch('/api/faculty/reports'),
      ]);

      document.getElementById('facultyName').textContent = meData.user.name;
      document.getElementById('facultyMeta').textContent = `${meData.user.srn || 'FAC'} • ${meData.user.email}`;

      const st = dashData.stats;
      document.getElementById('kpiFacExams').textContent = st.total_exams;
      document.getElementById('kpiFacActive').textContent = st.active_exams;
      document.getElementById('kpiFacPending').textContent = st.pending_evaluations;
      document.getElementById('kpiFacMal').textContent = st.total_violations;

      examsCache = examsData.exams || [];
      const filterSel = document.getElementById('filterExamSub');
      const prevVal = filterSel.value;
      filterSel.innerHTML =
        '<option value="">All Examinations</option>' +
        examsCache.map((ex) => `<option value="${ex.exam_id}">${Pariksha.escapeHtml(ex.exam_name)}</option>`).join('');
      filterSel.value = prevVal;

      const examsBody = document.getElementById('facExamsBody');
      examsBody.innerHTML = examsCache
        .map(
          (ex) => `
        <tr>
          <td><div class="fw-semibold">#${ex.exam_id} ${Pariksha.escapeHtml(ex.exam_name)}</div></td>
          <td>${Pariksha.escapeHtml(ex.subject)}</td>
          <td class="small">
            <div>${Pariksha.formatDateTime(ex.start_time)}</div>
            <div class="text-muted">to ${Pariksha.formatDateTime(ex.end_time)}</div>
          </td>
          <td>${ex.duration}m / ${ex.maximum_marks} marks</td>
          <td><span class="badge bg-light text-dark border">${Pariksha.escapeHtml(ex.assigned_division)}</span></td>
          <td><button class="btn btn-sm btn-outline-info manage-q-btn" data-id="${ex.exam_id}" data-name="${Pariksha.escapeHtml(ex.exam_name)}">${ex.question_count} Questions</button></td>
          <td>${Pariksha.statusBadge(ex.status)}</td>
          <td class="text-nowrap">
            <button class="btn btn-sm btn-outline-primary edit-exam-btn" data-id="${ex.exam_id}">Edit</button>
            <button class="btn btn-sm btn-outline-danger del-exam-btn" data-id="${ex.exam_id}">Delete</button>
          </td>
        </tr>`
        )
        .join('');

      examsBody.querySelectorAll('.manage-q-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeExamIdForQ = Number(btn.dataset.id);
          document.getElementById('qModalTitle').textContent = `Questions — ${btn.dataset.name}`;
          loadExamQuestions(activeExamIdForQ);
          questionsModal.show();
        });
      });

      examsBody.querySelectorAll('.edit-exam-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ex = examsCache.find((x) => x.exam_id === Number(btn.dataset.id));
          if (!ex) return;
          document.getElementById('examModalTitle').textContent = `Edit Exam #${ex.exam_id}`;
          document.getElementById('editExamId').value = ex.exam_id;
          document.getElementById('exName').value = ex.exam_name;
          document.getElementById('exSubject').value = ex.subject;
          document.getElementById('exDate').value = String(ex.exam_date).slice(0, 10);
          document.getElementById('exStart').value = toLocalInput(ex.start_time);
          document.getElementById('exEnd').value = toLocalInput(ex.end_time);
          document.getElementById('exDuration').value = ex.duration;
          document.getElementById('exMaxMarks').value = ex.maximum_marks;
          document.getElementById('exDivision').value = ex.assigned_division;
          document.getElementById('exStatus').value = ex.status;
          document.getElementById('exInstructions').value = ex.instructions;
          document.getElementById('exCopyPaste').checked = Boolean(ex.copy_paste_restricted);
          document.getElementById('exCamera').checked = Boolean(ex.camera_monitoring_enabled);
          examModal.show();
        });
      });

      examsBody.querySelectorAll('.del-exam-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete this examination and all its sessions?')) return;
          await Pariksha.apiFetch(`/api/faculty/exams/${btn.dataset.id}`, { method: 'DELETE' });
          Pariksha.showToast('Examination deleted.', 'info');
          loadAll();
        });
      });

      // Malpractice
      document.getElementById('facMalSummaryBody').innerHTML = (malData.studentSummaries || [])
        .map(
          (m) => `
        <tr>
          <td class="fw-semibold">${Pariksha.escapeHtml(m.student_name)}</td>
          <td>${Pariksha.escapeHtml(m.srn)}</td>
          <td>${Pariksha.escapeHtml(m.exam_name)}</td>
          <td><span class="badge bg-danger">${m.tab_switch_count}</span></td>
          <td>${m.warning_count} / 3</td>
          <td>${m.is_terminated ? '<span class="badge bg-danger">TERMINATED</span>' : '<span class="badge bg-warning text-dark">Active/Completed</span>'}</td>
          <td class="small">${Pariksha.formatDateTime(m.last_violation_at)}</td>
        </tr>`
        )
        .join('') || '<tr><td colspan="7" class="text-center text-muted py-3">No violations recorded.</td></tr>';

      document.getElementById('facMalEventsBody').innerHTML = (malData.events || [])
        .map(
          (ev) => `
        <tr>
          <td class="small">${Pariksha.formatDateTime(ev.event_time)}</td>
          <td>${Pariksha.escapeHtml(ev.student_name)} (${Pariksha.escapeHtml(ev.srn)})</td>
          <td>${Pariksha.escapeHtml(ev.exam_name)}</td>
          <td><code>${Pariksha.escapeHtml(ev.event_type)}</code></td>
          <td><span class="badge bg-warning text-dark">${ev.warning_number}</span></td>
          <td>${Pariksha.escapeHtml(ev.action_taken)}</td>
          <td class="small text-muted">${Pariksha.escapeHtml(ev.details)}</td>
        </tr>`
        )
        .join('');

      // Students (Read-only)
      document.getElementById('facStudentsBody').innerHTML = (studentsData.students || [])
        .map(
          (s) => `
        <tr>
          <td class="fw-semibold">${Pariksha.escapeHtml(s.srn)}</td>
          <td>${Pariksha.escapeHtml(s.name)}</td>
          <td class="small">${Pariksha.escapeHtml(s.email)}</td>
          <td>${Pariksha.escapeHtml(s.division)}</td>
          <td>${Pariksha.statusBadge(s.account_status)}</td>
        </tr>`
        )
        .join('');

      // Reports
      document.getElementById('facReportsBody').innerHTML = (reportsData.reports || [])
        .map(
          (r) => `
        <tr>
          <td class="fw-semibold">${Pariksha.escapeHtml(r.exam_name)}</td>
          <td>${r.present_count}</td>
          <td><span class="badge bg-danger">${r.terminated_count}</span></td>
          <td>${r.average_marks} (${r.average_percentage}%)</td>
          <td><span class="text-success fw-semibold">${r.pass_count}</span> / <span class="text-danger fw-semibold">${r.fail_count}</span></td>
        </tr>`
        )
        .join('');

      await loadSubmissions();
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  }

  loadAll();
});
