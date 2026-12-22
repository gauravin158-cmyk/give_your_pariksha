import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import StatusBadge from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatExamTimer } from '../utils/api';

const DEFAULT_C = '#include <stdio.h>\nint main() {\n    return 0;\n}\n';
const DEFAULT_CPP = '#include <iostream>\nusing namespace std;\nint main() {\n    return 0;\n}\n';

export default function ExamWorkspace() {
  const { examId } = useParams();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [exam, setExam] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [stateByQ, setStateByQ] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [warningCount, setWarningCount] = useState(0);
  const [fiveMinAlert, setFiveMinAlert] = useState(false);
  const [saveIndicator, setSaveIndicator] = useState('');
  const [running, setRunning] = useState(false);
  const [runnerStatusText, setRunnerStatusText] = useState(
    'Click "Run Sample" or "Run & Test All Cases" to execute your C/C++ code.'
  );
  const [activeChipIdx, setActiveChipIdx] = useState(0);

  const [warningModalText, setWarningModalText] = useState(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [finishedState, setFinishedState] = useState(null);

  const sessionRef = useRef(null);
  const examRef = useRef(null);
  const questionsRef = useRef([]);
  const stateByQRef = useRef({});
  const examEndedRef = useRef(false);
  const fiveMinWarnedRef = useRef(false);
  const lastViolationTsRef = useRef(0);
  const saveTimeoutRef = useRef(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    examRef.current = exam;
  }, [exam]);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);
  useEffect(() => {
    stateByQRef.current = stateByQ;
  }, [stateByQ]);

  const showFinished = useCallback((info) => {
    examEndedRef.current = true;
    setFinishedState(info);
    setShowSubmitModal(false);
    setWarningModalText(null);
  }, []);

  const submitExam = useCallback(
    async (autoSubmitted = false) => {
      if (examEndedRef.current || !sessionRef.current) return;
      examEndedRef.current = true;
      setShowSubmitModal(false);

      const payloadAnswers = questionsRef.current.map((q) => {
        const st = stateByQRef.current[q.question_id] || { language: 'cpp', codeByLang: {} };
        return {
          questionId: q.question_id,
          language: st.language,
          answer: st.codeByLang[st.language] || '',
        };
      });

      try {
        const res = await apiFetch(`/api/student/sessions/${sessionRef.current.session_id}/submit`, {
          method: 'POST',
          body: JSON.stringify({ autoSubmitted, answers: payloadAnswers }),
        });
        showFinished({
          terminated: false,
          title: autoSubmitted
            ? 'Time Expired — Assessment Auto-Submitted'
            : 'Assessment Submitted Successfully',
          message: res.message,
          resultSummary: res.resultSummary,
        });
      } catch (err) {
        showToast(err.message, 'danger');
      }
    },
    [showFinished, showToast]
  );

  const reportViolation = useCallback(
    async (eventType, details) => {
      if (examEndedRef.current || !sessionRef.current) return;
      const now = Date.now();
      if (eventType !== 'copy_paste_attempt' && now - lastViolationTsRef.current < 900) return;
      if (eventType !== 'copy_paste_attempt') lastViolationTsRef.current = now;

      try {
        const data = await apiFetch(
          `/api/student/sessions/${sessionRef.current.session_id}/malpractice`,
          {
            method: 'POST',
            body: JSON.stringify({ eventType, details }),
          }
        );

        if (eventType === 'copy_paste_attempt') {
          showToast(data.message, 'warning');
          return;
        }

        const warnsShown = Math.min(3, data.warningNumber || 0);
        setWarningCount(warnsShown);

        if (data.terminated) {
          showFinished({
            terminated: true,
            title: 'Examination Automatically Terminated',
            message: data.message,
            resultSummary: null,
          });
        } else {
          setWarningModalText(data.message);
        }
      } catch {
        // ignore network hiccup on violation report
      }
    },
    [showFinished, showToast]
  );

  // Load exam session
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const startData = await apiFetch(`/api/student/exams/${examId}/start`, { method: 'POST' });
        const sessData = await apiFetch(`/api/student/sessions/${startData.session.session_id}`);
        if (cancelled) return;

        const sess = sessData.session;
        const ex = sessData.exam;
        const qs = sessData.questions || [];

        setSession(sess);
        setExam(ex);
        setQuestions(qs);
        setRemainingSeconds(sessData.remainingSeconds);
        setWarningCount(Math.min(3, sess.warning_count || 0));

        if (sessData.autoSubmitted || sess.status !== 'in_progress') {
          showFinished({
            terminated: sess.status === 'terminated',
            title: sess.status === 'terminated' ? 'Examination Terminated' : 'Examination Completed',
            message: `Session status: ${sess.status}`,
            resultSummary: sessData.resultSummary || null,
          });
          setLoading(false);
          return;
        }

        const initialStates = {};
        for (const q of qs) {
          initialStates[q.question_id] = {
            language: 'cpp',
            codeByLang: {
              c: q.starter_code_c || DEFAULT_C,
              cpp: q.starter_code_cpp || DEFAULT_CPP,
            },
            lastRun: null,
          };
        }
        for (const a of sessData.answers || []) {
          const st = initialStates[a.question_id];
          if (!st) continue;
          st.language = a.language === 'c' ? 'c' : 'cpp';
          if (a.answer) st.codeByLang[st.language] = a.answer;
          if (a.last_run_summary) st.lastRun = a.last_run_summary;
        }
        setStateByQ(initialStates);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          showFinished({
            terminated: true,
            title: 'Cannot Open Assessment',
            message: err.message,
            resultSummary: null,
          });
          setLoading(false);
        }
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [examId, showFinished]);

  // Countdown timer + 5-min warning + auto-submit
  useEffect(() => {
    if (loading || finishedState || !session) return undefined;

    const timer = setInterval(() => {
      if (examEndedRef.current) return;
      setRemainingSeconds((prev) => {
        const next = prev - 1;
        if (next <= 300 && next > 0 && !fiveMinWarnedRef.current) {
          fiveMinWarnedRef.current = true;
          setFiveMinAlert(true);
          showToast('5-Minute Warning: Less than 5 minutes remaining!', 'warning');
          apiFetch(`/api/student/sessions/${session.session_id}/warning-5m`, {
            method: 'POST',
          }).catch(() => {});
        }
        if (next <= 0) {
          submitExam(true);
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [loading, finishedState, session, showToast, submitExam]);

  // Anti-cheating listeners (tab switch, blur, duplicate tab, copy/paste blocking)
  useEffect(() => {
    if (loading || finishedState || !session || !exam) return undefined;

    const handleVisibility = () => {
      if (document.hidden) {
        reportViolation('tab_switch', 'Student switched browser tab or minimized window');
      }
    };
    const handleBlur = () => {
      if (!document.hidden) {
        reportViolation('window_blur', 'Student clicked outside the examination window');
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(`pariksha_exam_${exam.exam_id}`);
      channel.postMessage({ type: 'ping', sessionId: session.session_id });
      channel.onmessage = (ev) => {
        if (ev.data?.type === 'ping') {
          channel.postMessage({ type: 'duplicate_detected' });
          reportViolation('duplicate_tab', 'Attempted to open another examination tab');
        } else if (ev.data?.type === 'duplicate_detected') {
          reportViolation('duplicate_tab', 'Duplicate examination tab detected');
        }
      };
    }

    const blockCopyPaste = (e) => {
      if (e.target && e.target.id === 'codeEditor') return;
      e.preventDefault();
      reportViolation('copy_paste_attempt', `Blocked ${e.type} outside code editor`);
    };

    if (exam.copy_paste_restricted) {
      ['copy', 'cut', 'paste', 'contextmenu'].forEach((evt) => {
        document.addEventListener(evt, blockCopyPaste);
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      if (channel) channel.close();
      if (exam.copy_paste_restricted) {
        ['copy', 'cut', 'paste', 'contextmenu'].forEach((evt) => {
          document.removeEventListener(evt, blockCopyPaste);
        });
      }
    };
  }, [loading, finishedState, session, exam, reportViolation]);

  const currentQuestion = questions[currentIndex] || null;
  const currentState = currentQuestion
    ? stateByQ[currentQuestion.question_id] || {
        language: 'cpp',
        codeByLang: { c: DEFAULT_C, cpp: DEFAULT_CPP },
        lastRun: null,
      }
    : null;

  const saveAnswer = useCallback(
    async (questionId, language, answer) => {
      if (examEndedRef.current || !sessionRef.current) return;
      setSaveIndicator('Saving...');
      try {
        await apiFetch(`/api/student/sessions/${sessionRef.current.session_id}/answer`, {
          method: 'POST',
          body: JSON.stringify({ questionId, language, answer }),
        });
        setSaveIndicator('Saved');
      } catch {
        setSaveIndicator('Retry pending');
      }
    },
    []
  );

  const handleCodeChange = (newCode) => {
    if (!currentQuestion || !currentState) return;
    const qid = currentQuestion.question_id;
    const lang = currentState.language;

    setStateByQ((prev) => ({
      ...prev,
      [qid]: {
        ...prev[qid],
        codeByLang: {
          ...prev[qid].codeByLang,
          [lang]: newCode,
        },
      },
    }));

    clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      saveAnswer(qid, lang, newCode);
    }, 600);
  };

  const handleEditorKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.target;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${target.value.slice(0, start)}    ${target.value.slice(end)}`;
      handleCodeChange(updated);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  };

  const handleLanguageChange = (newLang) => {
    if (!currentQuestion || !currentState) return;
    const qid = currentQuestion.question_id;
    const code = currentState.codeByLang[newLang] || '';
    setStateByQ((prev) => ({
      ...prev,
      [qid]: {
        ...prev[qid],
        language: newLang,
      },
    }));
    saveAnswer(qid, newLang, code);
  };

  const handleResetCode = () => {
    if (!currentQuestion || !currentState) return;
    const qid = currentQuestion.question_id;
    const lang = currentState.language;
    const starter =
      lang === 'c' ? currentQuestion.starter_code_c || '' : currentQuestion.starter_code_cpp || '';
    setStateByQ((prev) => ({
      ...prev,
      [qid]: {
        ...prev[qid],
        codeByLang: {
          ...prev[qid].codeByLang,
          [lang]: starter,
        },
      },
    }));
    saveAnswer(qid, lang, starter);
  };

  const executeCode = async (mode) => {
    if (examEndedRef.current || !currentQuestion || !currentState || !session) return;
    const qid = currentQuestion.question_id;
    const lang = currentState.language;
    const code = currentState.codeByLang[lang] || '';

    setRunning(true);
    setRunnerStatusText(`Compiling & running ${lang.toUpperCase()}...`);
    try {
      const result = await apiFetch(`/api/student/sessions/${session.session_id}/run`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: qid,
          language: lang,
          code,
          mode,
        }),
      });
      setStateByQ((prev) => ({
        ...prev,
        [qid]: {
          ...prev[qid],
          lastRun: result,
        },
      }));
      setRunnerStatusText(`Runner: ${result.runner || 'gcc'}`);
      const resultsArr = result.results || [];
      const firstFail = resultsArr.findIndex((r) => !r.passed);
      setActiveChipIdx(firstFail >= 0 ? firstFail : 0);
    } catch (err) {
      showToast(err.message, 'danger');
      setRunnerStatusText('Execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleSelectQuestion = (idx) => {
    setCurrentIndex(idx);
    const q = questions[idx];
    const runData = q ? stateByQ[q.question_id]?.lastRun : null;
    if (runData?.results?.length) {
      const firstFail = runData.results.findIndex((r) => !r.passed);
      setActiveChipIdx(firstFail >= 0 ? firstFail : 0);
      setRunnerStatusText(`Runner: ${runData.runner || 'gcc'}`);
    } else {
      setActiveChipIdx(0);
      setRunnerStatusText('Click "Run Sample" or "Run & Test All Cases" to execute your C/C++ code.');
    }
  };

  const timerClass =
    remainingSeconds <= 60
      ? 'timer-pill bg-danger text-white'
      : remainingSeconds <= 300
      ? 'timer-pill bg-warning text-dark'
      : 'timer-pill bg-light text-dark';

  const lastRun = currentState?.lastRun || null;
  const runResults = lastRun?.results || [];
  const activeResult = runResults[activeChipIdx] || null;
  const solvedCount = questions.filter((q) => stateByQ[q.question_id]?.lastRun?.allPassed).length;

  return (
    <div className="exam-surface">
      {/* Header */}
      <nav className="navbar navbar-dark navbar-pariksha sticky-top px-3 py-2">
        <div className="container-fluid gap-2 flex-wrap">
          <div className="d-flex align-items-center gap-2">
            <span className="badge bg-light text-primary fw-bold">{exam?.subject || 'EXAM'}</span>
            <div>
              <div className="fw-bold text-white small">
                {exam?.exam_name || 'Loading Assessment...'}
              </div>
              {exam && (
                <div className="text-white-50" style={{ fontSize: '0.75rem' }}>
                  Max Marks: {exam.maximum_marks} &bull; C / C++
                </div>
              )}
            </div>
          </div>

          {!finishedState && (
            <div className="d-flex align-items-center gap-2 flex-wrap">
              {questions.map((q, idx) => {
                const st = stateByQ[q.question_id];
                let cls = 'btn-outline-light';
                let suffix = '';
                if (idx === currentIndex) {
                  cls = 'btn-light text-primary';
                } else if (st?.lastRun?.totalCount > 0) {
                  if (st.lastRun.allPassed) {
                    cls = 'btn-success';
                    suffix = ' ✓';
                  } else {
                    cls = 'btn-warning text-dark';
                    suffix = ` (${st.lastRun.passedCount}/${st.lastRun.totalCount})`;
                  }
                }
                return (
                  <button
                    key={q.question_id}
                    type="button"
                    className={`btn btn-sm q-palette-btn ${cls}`}
                    onClick={() => handleSelectQuestion(idx)}
                  >
                    Q{idx + 1}
                    {suffix}
                  </button>
                );
              })}
            </div>
          )}

          {!finishedState && !loading && (
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <span className="badge bg-warning text-dark">
                <i className="bi bi-exclamation-triangle-fill me-1" />
                Warnings: {warningCount} / 3
              </span>
              <div className={timerClass}>
                Time Remaining: <span>{formatExamTimer(remainingSeconds)}</span>
              </div>
              <button
                className="btn btn-success fw-semibold btn-sm px-3"
                onClick={() => setShowSubmitModal(true)}
              >
                <i className="bi bi-check2-circle me-1" />
                Finish &amp; Submit Exam
              </button>
            </div>
          )}
        </div>
      </nav>

      <main className="container-fluid px-3 px-lg-4 py-3">
        {loading ? (
          <div className="card card-panel p-5 text-center text-muted">
            Loading coding assessment workspace...
          </div>
        ) : finishedState ? (
          <div className="card card-panel p-5 text-center mx-auto my-4" style={{ maxWidth: 640 }}>
            <div className="fs-1 mb-2">
              {finishedState.terminated ? (
                <i className="bi bi-x-octagon-fill text-danger" />
              ) : (
                <i className="bi bi-check-circle-fill text-success" />
              )}
            </div>
            <h2 className="h4 fw-bold mb-2">{finishedState.title}</h2>
            <p className="text-muted mb-4">{finishedState.message}</p>

            {finishedState.resultSummary &&
              finishedState.resultSummary.resultStatus !== 'pending' &&
              exam && (
                <div className="bg-light rounded p-3 mb-4 border">
                  <div className="row text-center">
                    <div className="col-4">
                      <div className="small text-muted">Score</div>
                      <div className="fw-bold fs-5">
                        {finishedState.resultSummary.totalMarks} / {exam.maximum_marks}
                      </div>
                    </div>
                    <div className="col-4">
                      <div className="small text-muted">Problems Passed</div>
                      <div className="fw-bold fs-5">
                        {finishedState.resultSummary.questionsPassed} /{' '}
                        {finishedState.resultSummary.totalQuestions}
                      </div>
                    </div>
                    <div className="col-4">
                      <div className="small text-muted">Status</div>
                      <div className="mt-1">
                        <StatusBadge status={finishedState.resultSummary.resultStatus} />
                      </div>
                    </div>
                  </div>
                </div>
              )}

            <Link to="/student" className="btn btn-primary fw-semibold">
              Return to Student Dashboard
            </Link>
          </div>
        ) : (
          <>
            {fiveMinAlert && (
              <div className="alert alert-warning d-flex align-items-center py-2 mb-3" role="alert">
                <i className="bi bi-alarm-fill me-2" />
                <span>
                  <strong>5-Minute Warning:</strong> Less than 5 minutes remaining! Your code will
                  auto-submit at 00:00.
                </span>
              </div>
            )}

            <div className="ide-grid">
              {/* LEFT PANE */}
              <div className="card card-panel p-3 p-lg-4 problem-pane">
                {currentQuestion ? (
                  <>
                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2 pb-2 border-bottom">
                      <div>
                        <span className="badge bg-primary me-1">
                          Problem {currentIndex + 1} of {questions.length}
                        </span>
                        <span
                          className={`badge me-1 ${
                            currentQuestion.difficulty === 'Hard'
                              ? 'bg-danger'
                              : currentQuestion.difficulty === 'Easy'
                              ? 'bg-success'
                              : 'bg-warning text-dark'
                          }`}
                        >
                          {currentQuestion.difficulty || 'Medium'}
                        </span>
                        <span className="badge bg-light text-dark border">
                          {currentQuestion.marks} Marks
                        </span>
                      </div>
                      {lastRun && lastRun.totalCount > 0 ? (
                        <span
                          className={`badge ${
                            lastRun.allPassed ? 'bg-success' : 'bg-warning text-dark'
                          }`}
                        >
                          {lastRun.passedCount} / {lastRun.totalCount} Cases Passed
                        </span>
                      ) : (
                        <span className="badge bg-light text-dark border">Not Tested Yet</span>
                      )}
                    </div>

                    <h1 className="h5 fw-bold mb-2">
                      {currentQuestion.title || `Problem ${currentIndex + 1}`}
                    </h1>
                    <p className="mb-3" style={{ whiteSpace: 'pre-line' }}>
                      {currentQuestion.question_text}
                    </p>

                    {currentQuestion.constraints && (
                      <div className="mb-3">
                        <div className="small fw-bold text-uppercase text-muted mb-1">
                          Constraints
                        </div>
                        <div className="sample-box">{currentQuestion.constraints}</div>
                      </div>
                    )}

                    <div className="mb-3">
                      <div className="small fw-bold text-uppercase text-muted mb-2">
                        Sample Test Cases
                      </div>
                      {(currentQuestion.sampleTestCases || []).length === 0 ? (
                        <div className="small text-muted">No sample test cases.</div>
                      ) : (
                        <div className="d-grid gap-2">
                          {currentQuestion.sampleTestCases.map((tc, i) => (
                            <div className="border rounded p-2 bg-light" key={i}>
                              <div className="small fw-bold mb-1">Sample #{i + 1}</div>
                              <div className="row g-2">
                                <div className="col-6">
                                  <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                                    Input
                                  </div>
                                  <pre className="sample-box allow-select mb-0">
                                    {tc.input_data}
                                  </pre>
                                </div>
                                <div className="col-6">
                                  <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                                    Expected Output
                                  </div>
                                  <pre className="sample-box allow-select mb-0">
                                    {tc.expected_output}
                                  </pre>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="alert alert-light border small py-2 mb-0">
                      <i className="bi bi-lock-fill me-1 text-secondary" />
                      {currentQuestion.hiddenTestCaseCount || 0} hidden test case(s) will also be
                      evaluated when you click &ldquo;Run &amp; Test All Cases&rdquo;.
                    </div>
                  </>
                ) : (
                  <p className="text-muted mb-0">No problems configured.</p>
                )}
              </div>

              {/* RIGHT PANE */}
              <div className="d-grid gap-3">
                <div className="code-editor-shell shadow-sm">
                  <div className="code-editor-toolbar">
                    <div className="d-flex align-items-center gap-2">
                      <label htmlFor="langSelect" className="small fw-semibold mb-0">
                        Language:
                      </label>
                      <select
                        id="langSelect"
                        className="form-select form-select-sm"
                        style={{ width: 145 }}
                        value={currentState?.language || 'cpp'}
                        onChange={(e) => handleLanguageChange(e.target.value)}
                      >
                        <option value="cpp">C++ (g++ 17)</option>
                        <option value="c">C (gcc 11)</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-outline-secondary btn-sm py-0 px-2"
                        title="Reset to starter code"
                        onClick={handleResetCode}
                      >
                        <i className="bi bi-arrow-counterclockwise" /> Reset
                      </button>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <span className="small text-muted">{saveIndicator}</span>
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm fw-semibold"
                        disabled={running}
                        onClick={() => executeCode('sample')}
                      >
                        <i className="bi bi-play-fill me-1" />
                        Run Sample
                      </button>
                      <button
                        type="button"
                        className="btn btn-success btn-sm fw-semibold"
                        disabled={running}
                        onClick={() => executeCode('all')}
                      >
                        <i className="bi bi-check-all me-1" />
                        Run &amp; Test All Cases
                      </button>
                    </div>
                  </div>

                  <textarea
                    id="codeEditor"
                    className="code-textarea"
                    spellCheck={false}
                    placeholder="// Write your C or C++ solution here..."
                    value={currentState?.codeByLang[currentState.language] || ''}
                    onChange={(e) => handleCodeChange(e.target.value)}
                    onKeyDown={handleEditorKeyDown}
                  />
                </div>

                {/* Test Case Results Console */}
                <div className="test-console">
                  <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                    <h2 className="h6 fw-bold mb-0">
                      <i className="bi bi-terminal me-1" />
                      Test Case Results
                    </h2>
                    <span className="small text-muted">{runnerStatusText}</span>
                  </div>

                  {lastRun && !lastRun.compiled && (
                    <>
                      <div
                        className="alert alert-danger font-monospace small mb-2"
                        style={{ whiteSpace: 'pre-wrap' }}
                      >
                        {lastRun.compilerError || 'Compilation Error'}
                      </div>
                      <div className="alert alert-danger small py-2 mb-2">
                        Compilation failed. Fix the syntax/compiler errors and try again!
                      </div>
                    </>
                  )}

                  {lastRun && lastRun.compiled && (
                    <>
                      <div
                        className={`alert ${
                          lastRun.allPassed ? 'alert-success' : 'alert-warning'
                        } small py-2 mb-2`}
                      >
                        {lastRun.allPassed ? (
                          <>
                            <i className="bi bi-check-circle-fill me-1" />
                            <strong>
                              All {lastRun.passedCount} / {lastRun.totalCount} test cases passed!
                            </strong>
                            {lastRun.marksAwarded !== null &&
                              lastRun.marksAwarded !== undefined && (
                                <>
                                  {' '}
                                  ({lastRun.marksAwarded} / {lastRun.maxMarks} marks)
                                </>
                              )}
                          </>
                        ) : (
                          <>
                            <i className="bi bi-exclamation-triangle-fill me-1" />
                            <strong>
                              {lastRun.passedCount} / {lastRun.totalCount} test cases passed —{' '}
                              {lastRun.totalCount - lastRun.passedCount} failed.
                            </strong>{' '}
                            You can keep fixing your code and retrying until time ends!
                          </>
                        )}
                      </div>

                      <div className="d-flex flex-wrap gap-2 mb-3">
                        {runResults.map((r, i) => (
                          <button
                            key={i}
                            type="button"
                            className={`tc-chip ${r.passed ? 'passed' : 'failed'} ${
                              i === activeChipIdx ? 'active' : ''
                            }`}
                            onClick={() => setActiveChipIdx(i)}
                          >
                            <i className={`bi ${r.passed ? 'bi-check-lg' : 'bi-x-lg'} me-1`} />
                            Case {r.testcaseNumber}
                            {r.isHidden ? ' (Hidden)' : ''}
                          </button>
                        ))}
                      </div>

                      {activeResult && (
                        <div className="border rounded p-3 bg-light">
                          {activeResult.isHidden ? (
                            <>
                              <div className="d-flex justify-content-between align-items-center mb-1">
                                <strong>Test Case #{activeResult.testcaseNumber} (Hidden)</strong>
                                <span
                                  className={`badge ${
                                    activeResult.passed ? 'bg-success' : 'bg-danger'
                                  }`}
                                >
                                  {activeResult.status}
                                </span>
                              </div>
                              <p className="small text-muted mb-0">
                                {activeResult.passed
                                  ? 'Hidden test case passed!'
                                  : `This hidden test case failed (${activeResult.status}). Review edge cases/constraints and keep retrying until time ends.`}
                              </p>
                            </>
                          ) : (
                            <>
                              <div className="d-flex justify-content-between align-items-center mb-2">
                                <strong>Test Case #{activeResult.testcaseNumber} (Sample)</strong>
                                <span
                                  className={`badge ${
                                    activeResult.passed ? 'bg-success' : 'bg-danger'
                                  }`}
                                >
                                  {activeResult.status}
                                </span>
                              </div>
                              <div className="row g-2">
                                <div className="col-md-4">
                                  <div className="small fw-semibold text-muted mb-1">
                                    Input (stdin)
                                  </div>
                                  <div className="sample-box">{activeResult.input ?? ''}</div>
                                </div>
                                <div className="col-md-4">
                                  <div className="small fw-semibold text-muted mb-1">
                                    Expected Output
                                  </div>
                                  <div className="sample-box">
                                    {activeResult.expectedOutput ?? ''}
                                  </div>
                                </div>
                                <div className="col-md-4">
                                  <div className="small fw-semibold text-muted mb-1">
                                    Your Output
                                  </div>
                                  <div
                                    className={`sample-box ${
                                      activeResult.passed ? 'border-success' : 'border-danger'
                                    }`}
                                  >
                                    {activeResult.actualOutput || '(empty)'}
                                  </div>
                                </div>
                              </div>
                              {activeResult.stderr && (
                                <div className="mt-2 small text-danger font-monospace">
                                  <strong>stderr:</strong> {activeResult.stderr}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Malpractice Warning Modal */}
      {warningModalText && (
        <div
          className="modal d-block"
          tabIndex="-1"
          role="dialog"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)' }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-danger">
              <div className="modal-header bg-danger text-white">
                <h5 className="modal-title fw-bold">
                  <i className="bi bi-exclamation-octagon-fill me-2" />
                  Examination Warning
                </h5>
              </div>
              <div className="modal-body">
                <p className="fw-semibold mb-2">{warningModalText}</p>
                <p className="small text-muted mb-0">
                  All tab switches and monitoring events are permanently stored for Faculty and
                  Administrator review.
                </p>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setWarningModalText(null)}
                >
                  Return to Exam
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div
          className="modal d-block"
          tabIndex="-1"
          role="dialog"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)' }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title fw-bold">Finish &amp; Submit Examination?</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowSubmitModal(false)}
                />
              </div>
              <div className="modal-body">
                <p className="mb-2">
                  Once you finish the entire examination, you cannot edit your code anymore.
                </p>
                <p className="small text-muted mb-0">
                  Problems with all test cases passing: {solvedCount} / {questions.length}.
                </p>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowSubmitModal(false)}
                >
                  Keep Solving
                </button>
                <button
                  type="button"
                  className="btn btn-success fw-semibold"
                  onClick={() => submitExam(false)}
                >
                  Yes, Finish Exam
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
