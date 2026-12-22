document.addEventListener('DOMContentLoaded', async () => {
  const pathParts = window.location.pathname.split('/');
  const examId = pathParts[pathParts.length - 1];

  const warningModal = new bootstrap.Modal(document.getElementById('warningModal'));
  const submitModal = new bootstrap.Modal(document.getElementById('submitModal'));

  const codeEditor = document.getElementById('codeEditor');
  const langSelect = document.getElementById('langSelect');

  let session = null;
  let exam = null;
  let questions = [];
  // Per-question state: { codeByLang: { c, cpp }, language, testcasesPassed, totalTestcases, lastRun }
  let stateByQ = {};
  let currentIndex = 0;
  let remainingSeconds = 0;
  let timerInterval = null;
  let fiveMinWarned = false;
  let examEnded = false;
  let lastViolationTs = 0;
  let saveTimeout = null;
  let activeChipIdx = 0;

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
          <div class="col-4"><div class="small text-muted">Problems Passed</div><div class="fw-bold fs-5">${resultSummary.questionsPassed} / ${resultSummary.totalQuestions}</div></div>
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

  function getQState(q) {
    if (!stateByQ[q.question_id]) {
      stateByQ[q.question_id] = {
        language: 'cpp',
        codeByLang: {
          c: q.starter_code_c || '#include <stdio.h>\nint main() {\n    return 0;\n}\n',
          cpp: q.starter_code_cpp || '#include <iostream>\nusing namespace std;\nint main() {\n    return 0;\n}\n',
        },
        testcasesPassed: 0,
        totalTestcases: q.totalTestCaseCount || 0,
        lastRun: null,
      };
    }
    return stateByQ[q.question_id];
  }

  function renderPalette() {
    const pal = document.getElementById('questionPalette');
    pal.innerHTML = questions
      .map((q, idx) => {
        const st = getQState(q);
        let cls = 'btn-outline-light';
        let icon = '';
        if (idx === currentIndex) {
          cls = 'btn-light text-primary';
        } else if (st.lastRun && st.lastRun.totalCount > 0) {
          if (st.lastRun.allPassed) {
            cls = 'btn-success';
            icon = ' ✓';
          } else {
            cls = 'btn-warning text-dark';
            icon = ` (${st.lastRun.passedCount}/${st.lastRun.totalCount})`;
          }
        }
        return `<button type="button" class="btn btn-sm q-palette-btn ${cls}" data-idx="${idx}">Q${idx + 1}${icon}</button>`;
      })
      .join('');

    pal.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        currentIndex = Number(b.dataset.idx);
        renderProblem();
      });
    });
  }

  function renderTestCaseDetail(resItem) {
    const box = document.getElementById('tcDetailBox');
    if (!resItem) {
      box.classList.add('d-none');
      return;
    }
    box.classList.remove('d-none');

    if (resItem.isHidden) {
      box.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-1">
          <strong>Test Case #${resItem.testcaseNumber} (Hidden)</strong>
          <span class="badge ${resItem.passed ? 'bg-success' : 'bg-danger'}">${Pariksha.escapeHtml(resItem.status)}</span>
        </div>
        <p class="small text-muted mb-0">
          ${resItem.passed
            ? 'Hidden test case passed!'
            : 'This hidden test case failed (' + Pariksha.escapeHtml(resItem.status) + '). Review edge cases/constraints and keep retrying until time ends.'}
        </p>
      `;
      return;
    }

    box.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-2">
        <strong>Test Case #${resItem.testcaseNumber} (Sample)</strong>
        <span class="badge ${resItem.passed ? 'bg-success' : 'bg-danger'}">${Pariksha.escapeHtml(resItem.status)}</span>
      </div>
      <div class="row g-2">
        <div class="col-md-4">
          <div class="small fw-semibold text-muted mb-1">Input (stdin)</div>
          <div class="sample-box">${Pariksha.escapeHtml(resItem.input ?? '')}</div>
        </div>
        <div class="col-md-4">
          <div class="small fw-semibold text-muted mb-1">Expected Output</div>
          <div class="sample-box">${Pariksha.escapeHtml(resItem.expectedOutput ?? '')}</div>
        </div>
        <div class="col-md-4">
          <div class="small fw-semibold text-muted mb-1">Your Output</div>
          <div class="sample-box ${resItem.passed ? 'border-success' : 'border-danger'}">${Pariksha.escapeHtml(resItem.actualOutput || '(empty)')}</div>
        </div>
      </div>
      ${resItem.stderr ? `<div class="mt-2 small text-danger font-monospace"><strong>stderr:</strong> ${Pariksha.escapeHtml(resItem.stderr)}</div>` : ''}
    `;
  }

  function renderRunResults(runData) {
    const errBox = document.getElementById('compilerErrorBox');
    const banner = document.getElementById('runBanner');
    const chipsRow = document.getElementById('tcChipsRow');
    const detailBox = document.getElementById('tcDetailBox');
    const statusText = document.getElementById('runnerStatusText');

    if (!runData) {
      errBox.classList.add('d-none');
      banner.classList.add('d-none');
      chipsRow.innerHTML = '';
      detailBox.classList.add('d-none');
      statusText.textContent = 'Click "Run Sample" or "Run & Test All Cases" to execute your C/C++ code.';
      return;
    }

    statusText.textContent = `Runner: ${runData.runner || 'gcc'}`;

    if (!runData.compiled) {
      errBox.textContent = runData.compilerError || 'Compilation Error';
      errBox.classList.remove('d-none');
      banner.className = 'alert alert-danger small py-2 mb-2';
      banner.textContent = 'Compilation failed. Fix the syntax/compiler errors and try again!';
      banner.classList.remove('d-none');
      chipsRow.innerHTML = '';
      detailBox.classList.add('d-none');
      return;
    }

    errBox.classList.add('d-none');
    if (runData.allPassed) {
      banner.className = 'alert alert-success small py-2 mb-2';
      banner.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i><strong>All ${runData.passedCount} / ${runData.totalCount} test cases passed!</strong>${runData.marksAwarded !== null && runData.marksAwarded !== undefined ? ` (${runData.marksAwarded} / ${runData.maxMarks} marks)` : ''}`;
    } else {
      banner.className = 'alert alert-warning small py-2 mb-2';
      banner.innerHTML = `<i class="bi bi-exclamation-triangle-fill me-1"></i><strong>${runData.passedCount} / ${runData.totalCount} test cases passed — ${runData.totalCount - runData.passedCount} failed.</strong> You can keep fixing your code and retrying until time ends!`;
    }
    banner.classList.remove('d-none');

    const results = runData.results || [];
    activeChipIdx = Math.max(0, results.findIndex((r) => !r.passed));
    if (activeChipIdx === -1) activeChipIdx = 0;

    chipsRow.innerHTML = results
      .map(
        (r, i) => `
      <button type="button" class="tc-chip ${r.passed ? 'passed' : 'failed'} ${i === activeChipIdx ? 'active' : ''}" data-idx="${i}">
        ${r.passed ? '<i class="bi bi-check-lg me-1"></i>' : '<i class="bi bi-x-lg me-1"></i>'}
        Case ${r.testcaseNumber}${r.isHidden ? ' (Hidden)' : ''}
      </button>`
      )
      .join('');

    chipsRow.querySelectorAll('.tc-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        activeChipIdx = Number(chip.dataset.idx);
        chipsRow.querySelectorAll('.tc-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        renderTestCaseDetail(results[activeChipIdx]);
      });
    });

    if (results.length > 0) renderTestCaseDetail(results[activeChipIdx]);
  }

  function renderProblem() {
    if (!questions.length) {
      document.getElementById('problemTitle').textContent = 'No problems configured.';
      return;
    }

    const q = questions[currentIndex];
    const st = getQState(q);

    document.getElementById('questionCounterBadge').textContent = `Problem ${currentIndex + 1} of ${questions.length}`;
    document.getElementById('difficultyBadge').textContent = q.difficulty || 'Medium';
    document.getElementById('difficultyBadge').className = `badge ${q.difficulty === 'Hard' ? 'bg-danger' : q.difficulty === 'Easy' ? 'bg-success' : 'bg-warning text-dark'} me-1`;
    document.getElementById('questionMarksBadge').textContent = `${q.marks} Marks`;
    document.getElementById('problemTitle').textContent = q.title || `Problem ${currentIndex + 1}`;
    document.getElementById('questionText').textContent = q.question_text;

    const scoreBadge = document.getElementById('problemScoreBadge');
    if (st.lastRun && st.lastRun.totalCount > 0) {
      scoreBadge.className = `badge ${st.lastRun.allPassed ? 'bg-success' : 'bg-warning text-dark'}`;
      scoreBadge.textContent = `${st.lastRun.passedCount} / ${st.lastRun.totalCount} Cases Passed`;
    } else {
      scoreBadge.className = 'badge bg-light text-dark border';
      scoreBadge.textContent = 'Not Tested Yet';
    }

    const constraintsWrap = document.getElementById('constraintsWrap');
    if (q.constraints) {
      constraintsWrap.classList.remove('d-none');
      document.getElementById('constraintsBox').textContent = q.constraints;
    } else {
      constraintsWrap.classList.add('d-none');
    }

    const samples = q.sampleTestCases || [];
    const sampleList = document.getElementById('sampleCasesList');
    if (samples.length === 0) {
      sampleList.innerHTML = '<div class="small text-muted">No sample test cases.</div>';
    } else {
      sampleList.innerHTML = samples
        .map(
          (tc, i) => `
        <div class="border rounded p-2 bg-light">
          <div class="small fw-bold mb-1">Sample #${i + 1}</div>
          <div class="row g-2">
            <div class="col-6">
              <div class="text-muted" style="font-size:0.75rem;">Input</div>
              <pre class="sample-box allow-select mb-0">${Pariksha.escapeHtml(tc.input_data)}</pre>
            </div>
            <div class="col-6">
              <div class="text-muted" style="font-size:0.75rem;">Expected Output</div>
              <pre class="sample-box allow-select mb-0">${Pariksha.escapeHtml(tc.expected_output)}</pre>
            </div>
          </div>
        </div>`
        )
        .join('');
    }

    document.getElementById('hiddenCaseText').textContent = `${q.hiddenTestCaseCount || 0} hidden test case(s) will also be evaluated when you click "Run & Test All Cases".`;

    langSelect.value = st.language;
    codeEditor.value = st.codeByLang[st.language] || '';
    renderRunResults(st.lastRun);
    renderPalette();
  }

  async function saveCurrentCode() {
    if (examEnded || !questions.length) return;
    const q = questions[currentIndex];
    const st = getQState(q);
    st.codeByLang[st.language] = codeEditor.value;

    const ind = document.getElementById('saveIndicator');
    ind.textContent = 'Saving...';
    try {
      await Pariksha.apiFetch(`/api/student/sessions/${session.session_id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: q.question_id,
          language: st.language,
          answer: codeEditor.value,
        }),
      });
      ind.textContent = 'Saved';
    } catch {
      ind.textContent = 'Retry pending';
    }
  }

  async function executeCode(mode) {
    if (examEnded || !questions.length) return;
    const q = questions[currentIndex];
    const st = getQState(q);
    st.codeByLang[st.language] = codeEditor.value;

    const btnSample = document.getElementById('runSampleBtn');
    const btnAll = document.getElementById('runAllBtn');
    btnSample.disabled = true;
    btnAll.disabled = true;
    document.getElementById('runnerStatusText').textContent = `Compiling & running ${st.language.toUpperCase()}...`;

    try {
      const result = await Pariksha.apiFetch(`/api/student/sessions/${session.session_id}/run`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: q.question_id,
          language: st.language,
          code: codeEditor.value,
          mode,
        }),
      });
      st.lastRun = result;
      renderRunResults(result);
      renderPalette();

      const scoreBadge = document.getElementById('problemScoreBadge');
      scoreBadge.className = `badge ${result.allPassed ? 'bg-success' : 'bg-warning text-dark'}`;
      scoreBadge.textContent = `${result.passedCount} / ${result.totalCount} Cases Passed`;
    } catch (err) {
      Pariksha.showToast(err.message, 'danger');
    } finally {
      btnSample.disabled = false;
      btnAll.disabled = false;
    }
  }

  async function submitExam(autoSubmitted = false) {
    if (examEnded) return;
    examEnded = true;
    if (timerInterval) clearInterval(timerInterval);
    submitModal.hide();

    const payloadAnswers = questions.map((q) => {
      const st = getQState(q);
      return {
        questionId: q.question_id,
        language: st.language,
        answer: st.codeByLang[st.language] || '',
      };
    });

    try {
      const res = await Pariksha.apiFetch(`/api/student/sessions/${session.session_id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ autoSubmitted, answers: payloadAnswers }),
      });
      showFinishedScreen({
        terminated: false,
        title: autoSubmitted ? 'Time Expired — Assessment Auto-Submitted' : 'Assessment Submitted Successfully',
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
      // ignore
    }
  }

  // Editor events
  langSelect.addEventListener('change', () => {
    const q = questions[currentIndex];
    const st = getQState(q);
    st.codeByLang[st.language] = codeEditor.value;
    st.language = langSelect.value;
    codeEditor.value = st.codeByLang[st.language] || '';
    saveCurrentCode();
  });

  document.getElementById('resetCodeBtn').addEventListener('click', () => {
    const q = questions[currentIndex];
    const st = getQState(q);
    const starter = st.language === 'c' ? q.starter_code_c : q.starter_code_cpp;
    st.codeByLang[st.language] = starter || '';
    codeEditor.value = st.codeByLang[st.language];
    saveCurrentCode();
  });

  codeEditor.addEventListener('input', () => {
    const q = questions[currentIndex];
    const st = getQState(q);
    st.codeByLang[st.language] = codeEditor.value;
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveCurrentCode, 600);
  });

  // Tab indentation in code editor
  codeEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = codeEditor.selectionStart;
      const end = codeEditor.selectionEnd;
      codeEditor.value = `${codeEditor.value.slice(0, start)}    ${codeEditor.value.slice(end)}`;
      codeEditor.selectionStart = codeEditor.selectionEnd = start + 4;
    }
  });

  document.getElementById('runSampleBtn').addEventListener('click', () => executeCode('sample'));
  document.getElementById('runAllBtn').addEventListener('click', () => executeCode('all'));

  document.getElementById('submitExamBtn').addEventListener('click', () => {
    const solved = questions.filter((q) => getQState(q).lastRun?.allPassed).length;
    document.getElementById('submitSummaryText').textContent = `Problems with all test cases passing: ${solved} / ${questions.length}.`;
    submitModal.show();
  });
  document.getElementById('confirmSubmitBtn').addEventListener('click', () => submitExam(false));

  // Load Exam Session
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

    for (const q of questions) getQState(q);
    for (const a of sessData.answers || []) {
      const q = questions.find((x) => x.question_id === a.question_id);
      if (!q) continue;
      const st = getQState(q);
      st.language = a.language === 'c' ? 'c' : 'cpp';
      if (a.answer) st.codeByLang[st.language] = a.answer;
      if (a.last_run_summary) st.lastRun = a.last_run_summary;
    }

    document.getElementById('courseBadge').textContent = exam.subject;
    document.getElementById('examTitle').textContent = exam.exam_name;
    document.getElementById('examSub').textContent = `Max Marks: ${exam.maximum_marks} • C / C++`;
    document.getElementById('warningCountText').textContent = `${Math.min(3, session.warning_count || 0)} / 3`;

    renderProblem();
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
      if (document.hidden) reportViolation('tab_switch', 'Student switched browser tab or minimized window');
    });

    window.addEventListener('blur', () => {
      if (!document.hidden) reportViolation('window_blur', 'Student clicked outside the examination window');
    });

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

    // Strict No-Paste enforcement inside the answer/code editor (plus copy/cut restriction)
    const blockPasteAndLog = (e, reason) => {
      e.preventDefault();
      e.stopPropagation();
      reportViolation('copy_paste_attempt', reason);
    };

    codeEditor.addEventListener('paste', (e) => blockPasteAndLog(e, 'Blocked paste into answer editor'));
    codeEditor.addEventListener('drop', (e) => blockPasteAndLog(e, 'Blocked drag-and-drop into answer editor'));
    codeEditor.addEventListener('dragover', (e) => e.preventDefault());
    codeEditor.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      Pariksha.showToast('Right-click paste is disabled in the answer editor.', 'warning');
    });
    codeEditor.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromPasteAsQuotation' || e.inputType === 'insertFromDrop') {
        blockPasteAndLog(e, `Blocked ${e.inputType} into answer editor`);
      }
    });
    codeEditor.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if ((mod && e.key.toLowerCase() === 'v') || (e.shiftKey && e.key === 'Insert')) {
        blockPasteAndLog(e, 'Blocked keyboard paste shortcut in answer editor');
      }
    });

    if (exam.copy_paste_restricted) {
      ['copy', 'cut', 'paste', 'contextmenu'].forEach((evt) => {
        document.addEventListener(
          evt,
          (e) => {
            if (evt === 'paste') {
              blockPasteAndLog(e, 'Blocked paste during exam');
              return;
            }
            if (evt === 'contextmenu') {
              e.preventDefault();
              return;
            }
            if (e.target && e.target.id === 'codeEditor' && (evt === 'copy' || evt === 'cut')) {
              blockPasteAndLog(e, `Blocked ${evt} in answer editor`);
              return;
            }
            blockPasteAndLog(e, `Blocked ${evt} during exam`);
          },
          true
        );
      });
    }
  } catch (err) {
    showFinishedScreen({
      terminated: true,
      title: 'Cannot Open Assessment',
      message: err.message,
      resultSummary: null,
    });
  }
});
