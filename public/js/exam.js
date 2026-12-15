document.addEventListener('DOMContentLoaded', async () => {
  const pathParts = window.location.pathname.split('/');
  const examId = pathParts[pathParts.length - 1];

  const warningModal = new bootstrap.Modal(document.getElementById('warningModal'));
  const submitModal = new bootstrap.Modal(document.getElementById('submitModal'));

  let session = null;
  let exam = null;
  let questions = [];
  let answersMap = {};
  let currentIndex = 0;
  let remainingSeconds = 0;
  let timerInterval = null;
  let fiveMinWarned = false;
  let examEnded = false;
  let lastViolationTs = 0;
  let saveTimeout = null;

  function showFinishedScreen({ terminated, title, message, resultSummary }) {
    examEnded = true;
    if (timerInterval) clearInterval(timerInterval);
    document.getElementById('examWorkspace').classList.add('d-none');
    document.getElementById('fiveMinAlert').classList.add('d-none');
    document.getElementById('submitExamBtn').classList.add('d-none');

    const card = document.getElementById('examFinishedCard');
    card.classList.remove('d-none');
    document.getElementById('finishIcon').innerHTML = terminated
      ? '<i class="bi bi-x-octagon-fill text-danger"></i>'
      : '<i class="bi bi-check-circle-fill text-success"></i>';
    document.getElementById('finishTitle').textContent = title;
    document.getElementById('finishMessage').textContent = message;

    if (resultSummary && resultSummary.resultStatus !== 'pending') {
      const statsEl = document.getElementById('finishStats');
      statsEl.classList.remove('d-none');
      statsEl.innerHTML = `
        <div class="row text-center">
          <div class="col-4"><div class="small text-muted">Score</div><div class="fw-bold fs-5">${resultSummary.totalMarks} / ${exam.maximum_marks}</div></div>
          <div class="col-4"><div class="small text-muted">Percentage</div><div class="fw-bold fs-5">${resultSummary.pct}%</div></div>
          <div class="col-4"><div class="small text-muted">Status</div><div class="mt-1">${Pariksha.statusBadge(resultSummary.resultStatus)}</div></div>
        </div>`;
    }
  }

  function updateTimerUI() {
    const timerText = document.getElementById('timerText');
    const timerBox = document.getElementById('timerBox');
    timerText.textContent = Pariksha.formatExamTimer(remainingSeconds);

    if (remainingSeconds <= 60) {
      timerBox.className = 'timer-pill bg-danger text-white';
    } else if (remainingSeconds <= 300) {
      timerBox.className = 'timer-pill bg-warning text-dark';
      if (!fiveMinWarned) {
        fiveMinWarned = true;
        document.getElementById('fiveMinAlert').classList.remove('d-none');
        document.getElementById('fiveMinAlert').classList.add('d-flex');
        Pariksha.showToast('5-Minute Warning: Less than 5 minutes remaining!', 'warning');
        Pariksha.apiFetch(`/api/student/sessions/${session.session_id}/warning-5m`, { method: 'POST' }).catch(() => {});
      }
    }
  }

  function renderPalette() {
    const pal = document.getElementById('questionPalette');
    pal.innerHTML = questions
      .map((q, idx) => {
        const answered = Boolean(answersMap[q.question_id] && String(answersMap[q.question_id]).trim() !== '');
        let cls = 'btn-outline-secondary';
        if (idx === currentIndex) cls = 'btn-primary';
        else if (answered) cls = 'btn-success';
        return `<button type="button" class="btn btn-sm q-palette-btn ${cls}" data-idx="${idx}">${idx + 1}</button>`;
      })
      .join('');
    pal.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        currentIndex = Number(b.dataset.idx);
        renderQuestion();
      });
    });
  }

  async function persistAnswer(questionId, value) {
    answersMap[questionId] = value;
    renderPalette();
    const ind = document.getElementById('saveIndicator');
    ind.textContent = 'Saving...';
    try {
      await Pariksha.apiFetch(`/api/student/sessions/${session.session_id}/answer`, {
        method: 'POST',
        body: JSON.stringify({ questionId, answer: value }),
      });
      ind.textContent = 'Answer saved';
    } catch {
      ind.textContent = 'Save retry pending';
    }
  }

  function renderQuestion() {
    if (!questions.length) {
      document.getElementById('questionText').textContent = 'No questions configured for this examination.';
      document.getElementById('answerArea').innerHTML = '';
      return;
    }

    const q = questions[currentIndex];
    document.getElementById('questionCounterBadge').textContent = `Question ${currentIndex + 1} of ${questions.length}`;
    document.getElementById('questionMarksBadge').textContent = `Marks: ${q.marks} • Type: ${q.question_type.toUpperCase()}`;
    document.getElementById('questionText').textContent = q.question_text;

    const area = document.getElementById('answerArea');
    const savedVal = answersMap[q.question_id] ?? '';

    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      const opts = Array.isArray(q.options) ? q.options : q.question_type === 'true_false' ? ['True', 'False'] : [];
      area.innerHTML = opts
        .map((opt, i) => {
          const checked = String(savedVal) === String(opt) ? 'checked' : '';
          const inputId = `q_${q.question_id}_opt_${i}`;
          return `
            <div class="form-check border rounded p-3 mb-2 ${checked ? 'border-primary bg-primary bg-opacity-10' : ''}">
              <input class="form-check-input ms-1 me-2" type="radio" name="q_${q.question_id}" id="${inputId}" value="${Pariksha.escapeHtml(opt)}" ${checked}>
              <label class="form-check-label w-100" for="${inputId}">${Pariksha.escapeHtml(opt)}</label>
            </div>`;
        })
        .join('');

      area.querySelectorAll('input[type="radio"]').forEach((radio) => {
        radio.addEventListener('change', (e) => {
          persistAnswer(q.question_id, e.target.value);
          renderQuestion();
        });
      });
    } else {
      area.innerHTML = `
        <textarea id="subjectiveAnswer" class="form-control" rows="6" placeholder="Write your answer here...">${Pariksha.escapeHtml(savedVal)}</textarea>
      `;
      const ta = document.getElementById('subjectiveAnswer');
      ta.addEventListener('input', (e) => {
        answersMap[q.question_id] = e.target.value;
        renderPalette();
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => persistAnswer(q.question_id, e.target.value), 500);
      });
    }

    document.getElementById('prevBtn').disabled = currentIndex === 0;
    document.getElementById('nextBtn').disabled = currentIndex === questions.length - 1;
    renderPalette();
  }

  async function submitExam(autoSubmitted = false) {
    if (examEnded) return;
    examEnded = true;
    if (timerInterval) clearInterval(timerInterval);
    submitModal.hide();

    const payloadAnswers = Object.entries(answersMap).map(([questionId, answer]) => ({
      questionId: Number(questionId),
      answer,
    }));

    try {
      const res = await Pariksha.apiFetch(`/api/student/sessions/${session.session_id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ autoSubmitted, answers: payloadAnswers }),
      });
      showFinishedScreen({
        terminated: false,
        title: autoSubmitted ? 'Time Expired — Examination Auto-Submitted' : 'Examination Submitted Successfully',
        message: res.message,
        resultSummary: res.resultSummary,
      });
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    }
  }

  async function reportViolation(eventType, details) {
    if (examEnded || !session) return;
    const now = Date.now();
    if (eventType !== 'copy_paste_attempt' && now - lastViolationTs < 900) return;
    if (eventType !== 'copy_paste_attempt') lastViolationTs = now;

    try {
      const data = await Pariksha.apiFetch(`/api/student/sessions/${session.session_id}/malpractice`, {
        method: 'POST',
        body: JSON.stringify({ eventType, details }),
      });

      if (eventType === 'copy_paste_attempt') {
        Pariksha.showToast(data.message, 'warning');
        return;
      }

      const warnsShown = Math.min(3, data.warningNumber || 0);
      document.getElementById('warningCountText').textContent = `${warnsShown} / 3`;
      document.getElementById('tabCountSide').textContent = data.tabSwitchCount || warnsShown;

      if (data.terminated) {
        warningModal.hide();
        showFinishedScreen({
          terminated: true,
          title: 'Examination Automatically Terminated',
          message: data.message,
          resultSummary: null,
        });
      } else {
        document.getElementById('warningModalText').textContent = data.message;
        warningModal.show();
      }
    } catch {
      // ignore transient network errors
    }
  }

  // Initialize session
  try {
    const startData = await Pariksha.apiFetch(`/api/student/exams/${examId}/start`, { method: 'POST' });
    const sessData = await Pariksha.apiFetch(`/api/student/sessions/${startData.session.session_id}`);

    session = sessData.session;
    exam = sessData.exam;
    questions = sessData.questions || [];
    remainingSeconds = sessData.remainingSeconds;

    if (sessData.autoSubmitted || session.status !== 'in_progress') {
      showFinishedScreen({
        terminated: session.status === 'terminated',
        title: session.status === 'terminated' ? 'Examination Terminated' : 'Examination Completed',
        message: `Session status: ${session.status}`,
        resultSummary: sessData.resultSummary || null,
      });
      return;
    }

    for (const a of sessData.answers || []) {
      answersMap[a.question_id] = a.answer;
    }

    document.getElementById('examTitle').textContent = exam.exam_name;
    document.getElementById('examSub').textContent = `${exam.subject} • Max Marks: ${exam.maximum_marks}`;
    document.getElementById('warningCountText').textContent = `${Math.min(3, session.warning_count || 0)} / 3`;
    document.getElementById('tabCountSide').textContent = session.tab_switch_count || 0;
    document.getElementById('cameraBadge').innerHTML = exam.camera_monitoring_enabled
      ? '<i class="bi bi-camera-video-fill me-1 text-success"></i>Camera: Ready'
      : '<i class="bi bi-camera-video-off me-1"></i>Camera: Disabled';

    renderQuestion();
    updateTimerUI();

    timerInterval = setInterval(() => {
      remainingSeconds -= 1;
      updateTimerUI();
      if (remainingSeconds <= 0) {
        submitExam(true);
      }
    }, 1000);

    // Anti-cheating listeners
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        reportViolation('tab_switch', 'Student switched browser tab or minimized window');
      }
    });

    window.addEventListener('blur', () => {
      if (!document.hidden) {
        reportViolation('window_blur', 'Student clicked outside the examination window');
      }
    });

    // Duplicate tab check
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(`pariksha_exam_${exam.exam_id}`);
      ch.postMessage({ type: 'ping', sessionId: session.session_id });
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'ping') {
          ch.postMessage({ type: 'duplicate_detected' });
          reportViolation('duplicate_tab', 'Attempted to open another examination tab');
        } else if (ev.data?.type === 'duplicate_detected') {
          reportViolation('duplicate_tab', 'Duplicate examination tab detected');
        }
      };
    }

    // Copy/Paste restrictions
    if (exam.copy_paste_restricted) {
      ['copy', 'cut', 'paste', 'contextmenu'].forEach((evt) => {
        document.addEventListener(evt, (e) => {
          e.preventDefault();
          reportViolation('copy_paste_attempt', `Blocked ${evt} action during exam`);
        });
      });
    }
  } catch (err) {
    showFinishedScreen({
      terminated: true,
      title: 'Cannot Open Examination',
      message: err.message,
      resultSummary: null,
    });
  }

  document.getElementById('prevBtn').addEventListener('click', () => {
    if (currentIndex > 0) {
      currentIndex -= 1;
      renderQuestion();
    }
  });

  document.getElementById('nextBtn').addEventListener('click', () => {
    if (currentIndex < questions.length - 1) {
      currentIndex += 1;
      renderQuestion();
    }
  });

  document.getElementById('submitExamBtn').addEventListener('click', () => {
    const answeredCount = Object.values(answersMap).filter((v) => String(v || '').trim() !== '').length;
    document.getElementById('submitSummaryText').textContent = `You have answered ${answeredCount} out of ${questions.length} questions.`;
    submitModal.show();
  });

  document.getElementById('confirmSubmitBtn').addEventListener('click', () => submitExam(false));
});
