document.addEventListener('DOMContentLoaded', () => {
  const examModal = new bootstrap.Modal(document.getElementById('examModal'));
  const questionsModal = new bootstrap.Modal(document.getElementById('questionsModal'));
  const evaluateModal = new bootstrap.Modal(document.getElementById('evaluateModal'));

  const DEFAULT_C = `#include <stdio.h>\n\nint main() {\n    // Read input from stdin and print output to stdout\n    return 0;\n}\n`;
  const DEFAULT_CPP = `#include <iostream>\nusing namespace std;\n\nint main() {\n    // Read input from stdin and print output to stdout\n    return 0;\n}\n`;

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

  function addTestCaseRow({ input_data = '', expected_output = '', is_hidden = false } = {}) {
    const container = document.getElementById('testCasesContainer');
    const idx = container.children.length + 1;
    const row = document.createElement('div');
    row.className = 'border rounded p-2 bg-light tc-row';
    row.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="small fw-bold tc-label">Test Case #${idx}</span>
        <div class="d-flex align-items-center gap-3">
          <div class="form-check form-switch mb-0">
            <input class="form-check-input tc-hidden" type="checkbox" ${is_hidden ? 'checked' : ''}>
            <label class="form-check-label small fw-semibold">Hidden Test Case</label>
          </div>
          <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 remove-tc-btn">Remove</button>
        </div>
      </div>
      <div class="row g-2">
        <div class="col-md-6">
          <textarea class="form-control form-control-sm font-monospace tc-input" rows="2" placeholder="Input (stdin)">${Pariksha.escapeHtml(input_data)}</textarea>
        </div>
        <div class="col-md-6">
          <textarea class="form-control form-control-sm font-monospace tc-expected" rows="2" placeholder="Expected Output (stdout)">${Pariksha.escapeHtml(expected_output)}</textarea>
        </div>
      </div>
    `;
    row.querySelector('.remove-tc-btn').addEventListener('click', () => {
      row.remove();
      document.querySelectorAll('#testCasesContainer .tc-row').forEach((r, i) => {
        r.querySelector('.tc-label').textContent = `Test Case #${i + 1}`;
      });
    });
    container.appendChild(row);
  }

  function resetQuestionForm() {
    document.getElementById('qEditId').value = '';
    document.getElementById('questionForm').reset();
    document.getElementById('qStarterC').value = DEFAULT_C;
    document.getElementById('qStarterCpp').value = DEFAULT_CPP;
    document.getElementById('qFormHeading').textContent = 'Add New C/C++ Coding Problem';
    document.getElementById('saveQBtn').innerHTML = '<i class="bi bi-save me-1"></i>Save Problem &amp; Test Cases';
    document.getElementById('cancelEditQBtn').classList.add('d-none');
    document.getElementById('testCasesContainer').innerHTML = '';
    addTestCaseRow({ input_data: '', expected_output: '', is_hidden: false });
    addTestCaseRow({ input_data: '', expected_output: '', is_hidden: true });
  }

  document.getElementById('addTestCaseBtn').addEventListener('click', () => addTestCaseRow());
  document.getElementById('cancelEditQBtn').addEventListener('click', resetQuestionForm);

  document.getElementById('newExamBtn').addEventListener('click', () => {
    document.getElementById('examModalTitle').textContent = 'Create DSA / DAA Assessment';
    document.getElementById('editExamId').value = '';
    document.getElementById('examForm').reset();
    document.getElementById('examFormError').classList.add('d-none');
    const today = new Date();
    document.getElementById('exDate').value = today.toISOString().slice(0, 10);
    document.getElementById('exStart').value = toLocalInput(today.toISOString());
    document.getElementById('exEnd').value = toLocalInput(new Date(today.getTime() + 3 * 3600000).toISOString());
    examModal.show();
  });

  document.getElementById('examForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('examFormError');
    errBox.classList.add('d-none');

    const startVal = document.getElementById('exStart').value;
    const endVal = document.getElementById('exEnd').value;
    const durationVal = Number(document.getElementById('exDuration').value);
    const maxMarksVal = Number(document.getElementById('exMaxMarks').value);

    const startMs = new Date(startVal).getTime();
    const endMs = new Date(endVal).getTime();

    if (!Number.isFinite(durationVal) || durationVal <= 0 || durationVal > 180) {
      errBox.textContent = 'Error: Maximum assessment duration is 3 hours (180 minutes).';
      errBox.classList.remove('d-none');
      return;
    }
    if (endMs <= startMs) {
      errBox.textContent = 'Error: End time must be after start time.';
      errBox.classList.remove('d-none');
      return;
    }
    if (endMs - startMs > 180 * 60 * 1000) {
      errBox.textContent = 'Error: Assessment cannot be conducted for more than 3 hours (180 minutes) between start and end time.';
      errBox.classList.remove('d-none');
      return;
    }
    if (!Number.isFinite(maxMarksVal) || maxMarksVal <= 0 || maxMarksVal > 100) {
      errBox.textContent = 'Error: Maximum marks must be less than or equal to 100.';
      errBox.classList.remove('d-none');
      return;
    }

    const id = document.getElementById('editExamId').value;
    const payload = {
      exam_name: document.getElementById('exName').value.trim(),
      subject: document.getElementById('exSubject').value,
      exam_date: document.getElementById('exDate').value,
      start_time: new Date(startVal).toISOString(),
      end_time: new Date(endVal).toISOString(),
      duration: durationVal,
      maximum_marks: maxMarksVal,
      assigned_division: document.getElementById('exDivision').value,
      status: document.getElementById('exStatus').value,
      instructions: document.getElementById('exInstructions').value.trim(),
      copy_paste_restricted: document.getElementById('exCopyPaste').checked,
      camera_monitoring_enabled: document.getElementById('exCamera').checked,
    };

    try {
      if (id) {
        await Pariksha.apiFetch(`/api/faculty/exams/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        Pariksha.showToast('Assessment updated.', 'success');
      } else {
        await Pariksha.apiFetch('/api/faculty/exams', { method: 'POST', body: JSON.stringify(payload) });
        Pariksha.showToast('Assessment created and students notified.', 'success');
      }
      examModal.hide();
      loadAll();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('d-none');
    }
  });

  document.getElementById('questionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editQId = document.getElementById('qEditId').value;
    const tcRows = Array.from(document.querySelectorAll('#testCasesContainer .tc-row'));
    const testCases = tcRows.map((row) => ({
      input_data: row.querySelector('.tc-input').value,
      expected_output: row.querySelector('.tc-expected').value,
      is_hidden: row.querySelector('.tc-hidden').checked,
    }));

    if (testCases.length === 0) {
      Pariksha.showToast('Please add at least one test case.', 'warning');
      return;
    }

    const payload = {
      title: document.getElementById('qTitle').value.trim(),
      difficulty: document.getElementById('qDifficulty').value,
      marks: Number(document.getElementById('qMarks').value),
      question_type: 'coding',
      question_text: document.getElementById('qText').value.trim(),
      constraints: document.getElementById('qConstraints').value.trim(),
      starter_code_c: document.getElementById('qStarterC').value,
      starter_code_cpp: document.getElementById('qStarterCpp').value,
      testCases,
    };

    try {
      if (editQId) {
        await Pariksha.apiFetch(`/api/faculty/questions/${editQId}`, { method: 'PUT', body: JSON.stringify(payload) });
        Pariksha.showToast('Coding problem & test cases updated.', 'success');
      } else {
        await Pariksha.apiFetch(`/api/faculty/exams/${activeExamIdForQ}/questions`, { method: 'POST', body: JSON.stringify(payload) });
        Pariksha.showToast('Coding problem added with test cases.', 'success');
      }
      resetQuestionForm();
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
      body.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">No coding problems added yet.</td></tr>';
      return;
    }
    body.innerHTML = data.questions
      .map((q, idx) => {
        const tcs = q.testCases || [];
        const hiddenCount = tcs.filter((t) => t.is_hidden).length;
        const visibleCount = tcs.length - hiddenCount;
        return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <div class="fw-semibold">${Pariksha.escapeHtml(q.title || 'Coding Problem')}</div>
            <div class="small text-muted">${Pariksha.escapeHtml(q.question_text.slice(0, 95))}${q.question_text.length > 95 ? '...' : ''}</div>
          </td>
          <td><span class="badge ${q.difficulty === 'Hard' ? 'bg-danger' : q.difficulty === 'Easy' ? 'bg-success' : 'bg-warning text-dark'}">${Pariksha.escapeHtml(q.difficulty || 'Medium')}</span></td>
          <td>${q.marks}</td>
          <td class="small">
            <span class="badge bg-info text-dark">${visibleCount} Visible</span>
            <span class="badge bg-dark">${hiddenCount} Hidden</span>
          </td>
          <td class="text-nowrap">
            <button class="btn btn-outline-primary btn-sm edit-q-btn" data-id="${q.question_id}">Edit</button>
            <button class="btn btn-outline-danger btn-sm del-q-btn" data-id="${q.question_id}">Remove</button>
          </td>
        </tr>`;
      })
      .join('');

    body.querySelectorAll('.edit-q-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = data.questions.find((x) => x.question_id === Number(btn.dataset.id));
        if (!q) return;
        document.getElementById('qEditId').value = q.question_id;
        document.getElementById('qTitle').value = q.title || '';
        document.getElementById('qDifficulty').value = q.difficulty || 'Medium';
        document.getElementById('qMarks').value = q.marks;
        document.getElementById('qText').value = q.question_text;
        document.getElementById('qConstraints').value = q.constraints || '';
        document.getElementById('qStarterC').value = q.starter_code_c || DEFAULT_C;
        document.getElementById('qStarterCpp').value = q.starter_code_cpp || DEFAULT_CPP;

        const tcContainer = document.getElementById('testCasesContainer');
        tcContainer.innerHTML = '';
        (q.testCases || []).forEach((tc) => addTestCaseRow(tc));
        if (!q.testCases || q.testCases.length === 0) addTestCaseRow();

        document.getElementById('qFormHeading').textContent = `Editing Problem #${q.question_id}`;
        document.getElementById('saveQBtn').textContent = 'Update Problem & Test Cases';
        document.getElementById('cancelEditQBtn').classList.remove('d-none');
      });
    });

    body.querySelectorAll('.del-q-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remove this coding problem from the assessment?')) return;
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
      <strong>Assessment:</strong> ${Pariksha.escapeHtml(s.exam_name)} &bull;
      <strong>Session:</strong> ${Pariksha.statusBadge(s.status)} &bull;
      <strong>Tab Switches:</strong> ${s.tab_switch_count}
    `;
    const container = document.getElementById('evalQuestionsContainer');
    container.innerHTML = data.questionsAndAnswers
      .map(
        (qa, idx) => `
      <div class="border rounded p-3">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <strong>Q${idx + 1}: ${Pariksha.escapeHtml(qa.title || qa.question_text)}</strong>
          <div>
            <span class="badge bg-secondary me-1">${Pariksha.escapeHtml((qa.language || 'cpp').toUpperCase())}</span>
            <span class="badge bg-info text-dark me-1">Cases: ${qa.testcases_passed || 0} / ${qa.total_testcases || 0}</span>
            <span class="badge bg-light text-dark border">Max: ${qa.max_marks}</span>
          </div>
        </div>
        <pre class="bg-dark text-light p-2 rounded small mb-2" style="max-height: 220px; overflow:auto;">${Pariksha.escapeHtml(qa.answer || '// No code submitted')}</pre>
        <div class="d-flex align-items-center gap-2">
          <label class="small fw-semibold mb-0">Marks Awarded:</label>
          <input type="number" class="form-control form-control-sm eval-mark-input" style="width: 100px;"
            data-qid="${qa.question_id}" data-max="${qa.max_marks}" min="0" max="${qa.max_marks}" step="0.5"
            value="${qa.marks_awarded !== null && qa.marks_awarded !== undefined ? qa.marks_awarded : 0}">
        </div>
      </div>`
      )
      .join('');

    const refreshEvalTotal = () => {
      const inputs = Array.from(document.querySelectorAll('.eval-mark-input'));
      const total = inputs.reduce((acc, inp) => acc + Number(inp.value || 0), 0);
      const badge = document.getElementById('evalTotalBadge');
      badge.textContent = `Total Graded Marks: ${total} / 100`;
      badge.className = total > 100 ? 'fw-bold small text-danger' : 'fw-bold small text-success';
    };
    container.querySelectorAll('.eval-mark-input').forEach((inp) => inp.addEventListener('input', refreshEvalTotal));
    document.getElementById('evalFormError').classList.add('d-none');
    refreshEvalTotal();
    evaluateModal.show();
  }

  document.getElementById('saveEvalBtn').addEventListener('click', async () => {
    const errBox = document.getElementById('evalFormError');
    errBox.classList.add('d-none');
    const inputs = Array.from(document.querySelectorAll('.eval-mark-input'));
    let total = 0;
    const grades = [];

    for (const inp of inputs) {
      const val = Number(inp.value || 0);
      const qMax = Number(inp.dataset.max || 100);
      if (val < 0 || val > qMax) {
        errBox.textContent = `Each question's marks must be between 0 and ${qMax}.`;
        errBox.classList.remove('d-none');
        return;
      }
      total += val;
      grades.push({ question_id: Number(inp.dataset.qid), marks_awarded: val });
    }

    if (total > 100) {
      errBox.textContent = `Total graded marks (${total}) must be less than or equal to 100.`;
      errBox.classList.remove('d-none');
      return;
    }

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
      errBox.textContent = err.message;
      errBox.classList.remove('d-none');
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
        <td><button class="btn btn-sm btn-outline-primary eval-btn" data-sid="${s.session_id}">View Code / Grade</button></td>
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
      document.getElementById('kpiFacSub').textContent = st.submitted_count;
      document.getElementById('kpiFacMal').textContent = st.total_violations;

      examsCache = examsData.exams || [];
      const filterSel = document.getElementById('filterExamSub');
      const prevVal = filterSel.value;
      filterSel.innerHTML =
        '<option value="">All Assessments</option>' +
        examsCache.map((ex) => `<option value="${ex.exam_id}">[${ex.subject}] ${Pariksha.escapeHtml(ex.exam_name)}</option>`).join('');
      filterSel.value = prevVal;

      const examsBody = document.getElementById('facExamsBody');
      examsBody.innerHTML = examsCache
        .map(
          (ex) => `
        <tr>
          <td><div class="fw-semibold">#${ex.exam_id} ${Pariksha.escapeHtml(ex.exam_name)}</div></td>
          <td><span class="badge ${ex.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'}">${Pariksha.escapeHtml(ex.subject)}</span></td>
          <td class="small">
            <div>${Pariksha.formatDateTime(ex.start_time)}</div>
            <div class="text-muted">to ${Pariksha.formatDateTime(ex.end_time)}</div>
          </td>
          <td>${ex.duration}m / ${ex.maximum_marks} marks</td>
          <td><span class="badge bg-light text-dark border">${Pariksha.escapeHtml(ex.assigned_division)}</span></td>
          <td><button class="btn btn-sm btn-outline-primary manage-q-btn" data-id="${ex.exam_id}" data-name="${Pariksha.escapeHtml(ex.exam_name)}">${ex.question_count} Problems &amp; Cases</button></td>
          <td>${Pariksha.statusBadge(ex.status)}</td>
          <td class="text-nowrap">
            ${ex.status === 'scheduled' ? `<button class="btn btn-sm btn-success start-now-btn" data-id="${ex.exam_id}">Start Exam</button>` : ''}
            <button class="btn btn-sm btn-outline-secondary edit-exam-btn" data-id="${ex.exam_id}">Edit</button>
            <button class="btn btn-sm btn-outline-danger del-exam-btn" data-id="${ex.exam_id}">Delete</button>
          </td>
        </tr>`
        )
        .join('');

      examsBody.querySelectorAll('.start-now-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const now = new Date();
          const ex = examsCache.find((x) => x.exam_id === Number(btn.dataset.id));
          const durMs = Math.min(180, Number(ex?.duration || 60)) * 60000;
          await Pariksha.apiFetch(`/api/faculty/exams/${btn.dataset.id}`, {
            method: 'PUT',
            body: JSON.stringify({
              status: 'active',
              start_time: now.toISOString(),
              end_time: new Date(now.getTime() + durMs).toISOString(),
            }),
          });
          Pariksha.showToast('Examination started! Students can now access it.', 'success');
          loadAll();
        });
      });

      examsBody.querySelectorAll('.manage-q-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeExamIdForQ = Number(btn.dataset.id);
          document.getElementById('qModalTitle').textContent = `Coding Problems & Test Cases — ${btn.dataset.name}`;
          resetQuestionForm();
          loadExamQuestions(activeExamIdForQ);
          questionsModal.show();
        });
      });

      examsBody.querySelectorAll('.edit-exam-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ex = examsCache.find((x) => x.exam_id === Number(btn.dataset.id));
          if (!ex) return;
          document.getElementById('examFormError').classList.add('d-none');
          document.getElementById('examModalTitle').textContent = `Edit Assessment #${ex.exam_id}`;
          document.getElementById('editExamId').value = ex.exam_id;
          document.getElementById('exName').value = ex.exam_name;
          document.getElementById('exSubject').value = ex.subject === 'DAA' ? 'DAA' : 'DSA';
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
          if (!confirm('Delete this assessment and all its sessions?')) return;
          await Pariksha.apiFetch(`/api/faculty/exams/${btn.dataset.id}`, { method: 'DELETE' });
          Pariksha.showToast('Assessment deleted.', 'info');
          loadAll();
        });
      });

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
