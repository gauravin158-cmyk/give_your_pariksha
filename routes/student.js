const express = require('express');
const pool = require('../db/pool');
const { authenticateApi, requireRole, getClientIp } = require('../middleware/auth');
const { logAudit, createNotification, syncStudentExamNotifications } = require('../utils/audit');
const { runCodeAgainstTestCases } = require('../utils/codeRunner');

const router = express.Router();
router.use(authenticateApi, requireRole('Student'));

async function isStudentAssignedToExam(student, exam) {
  if (exam.assigned_division === 'ALL' || exam.assigned_division === student.division) {
    return true;
  }
  const explicit = await pool.query(
    `SELECT 1 FROM exam_assignments WHERE exam_id = $1 AND student_id = $2`,
    [exam.exam_id, student.user_id]
  );
  return explicit.rowCount > 0;
}

async function finalizeAndScoreSession(client, session, exam, finalStatus, actorUserId) {
  await client.query(
    `UPDATE exam_sessions SET status = $1, end_time = COALESCE(end_time, NOW()) WHERE session_id = $2`,
    [finalStatus, session.session_id]
  );

  const qRes = await client.query(
    `SELECT q.question_id, q.question_type, q.marks, q.correct_answer
     FROM exam_questions eq
     JOIN questions q ON q.question_id = eq.question_id
     WHERE eq.exam_id = $1`,
    [exam.exam_id]
  );

  const ansRes = await client.query(
    `SELECT answer_id, question_id, answer, marks_awarded, is_correct, testcases_passed, total_testcases
     FROM answers WHERE session_id = $1`,
    [session.session_id]
  );
  const ansByQ = {};
  for (const a of ansRes.rows) ansByQ[a.question_id] = a;

  let totalMarks = 0;
  let questionsPassed = 0;
  let hasManualOnly = false;

  for (const q of qRes.rows) {
    const ans = ansByQ[q.question_id];
    if (q.question_type === 'coding') {
      const awarded = Number(ans?.marks_awarded || 0);
      totalMarks += awarded;
      if (ans?.is_correct) questionsPassed += 1;
    } else if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      const given = (ans?.answer || '').trim().toLowerCase();
      const expected = (q.correct_answer || '').trim().toLowerCase();
      const correct = Boolean(given && expected && given === expected);
      const awarded = correct ? Number(q.marks) : 0;
      totalMarks += awarded;
      if (correct) questionsPassed += 1;

      if (ans) {
        await client.query(
          `UPDATE answers SET marks_awarded = $1, is_correct = $2 WHERE answer_id = $3`,
          [awarded, correct, ans.answer_id]
        );
      }
    } else {
      hasManualOnly = true;
    }
  }

  totalMarks = Number(totalMarks.toFixed(2));
  const maxMarks = Number(exam.maximum_marks) || 1;
  const pct = Number(((totalMarks / maxMarks) * 100).toFixed(2));

  let resultStatus = 'pending';
  if (finalStatus === 'terminated') {
    resultStatus = 'terminated';
  } else if (!hasManualOnly) {
    resultStatus = pct >= 40 ? 'pass' : 'fail';
  }

  await client.query(
    `INSERT INTO results (
       exam_id, student_id, marks, maximum_marks, percentage,
       questions_passed, total_questions, result_status, evaluated_by, evaluated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (exam_id, student_id)
     DO UPDATE SET
       marks = EXCLUDED.marks,
       maximum_marks = EXCLUDED.maximum_marks,
       percentage = EXCLUDED.percentage,
       questions_passed = EXCLUDED.questions_passed,
       total_questions = EXCLUDED.total_questions,
       result_status = EXCLUDED.result_status,
       evaluated_at = EXCLUDED.evaluated_at`,
    [
      exam.exam_id,
      session.student_id,
      totalMarks,
      exam.maximum_marks,
      pct,
      questionsPassed,
      qRes.rowCount,
      resultStatus,
      actorUserId || null,
      resultStatus === 'pending' ? null : new Date(),
    ]
  );

  if (resultStatus !== 'pending' && resultStatus !== 'terminated') {
    await client.query(
      `INSERT INTO notifications (user_id, exam_id, message, notification_type)
       VALUES ($1, $2, $3, 'result_available')`,
      [
        session.student_id,
        exam.exam_id,
        `Result Available: You scored ${totalMarks}/${exam.maximum_marks} (${pct}%) in "${exam.exam_name}".`,
      ]
    );
  }

  return { totalMarks, pct, questionsPassed, totalQuestions: qRes.rowCount, resultStatus };
}

function computeRemainingSeconds(session, exam) {
  const startMs = new Date(session.start_time).getTime();
  const durationEndMs = startMs + Number(exam.duration) * 60 * 1000;
  const windowEndMs = new Date(exam.end_time).getTime();
  const hardDeadlineMs = Math.min(durationEndMs, windowEndMs);
  return Math.max(0, Math.floor((hardDeadlineMs - Date.now()) / 1000));
}

router.get('/dashboard', async (req, res) => {
  try {
    await syncStudentExamNotifications(req.user);

    const examsRes = await pool.query(
      `SELECT e.*,
              (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.exam_id)::int AS question_count,
              es.session_id, es.status AS session_status, es.start_time AS session_start, es.end_time AS session_end,
              es.tab_switch_count, es.warning_count
       FROM exams e
       LEFT JOIN exam_sessions es ON es.exam_id = e.exam_id AND es.student_id = $1
       WHERE e.status <> 'draft' AND e.status <> 'cancelled'
         AND (
           e.assigned_division = 'ALL'
           OR e.assigned_division = $2
           OR EXISTS (SELECT 1 FROM exam_assignments ea WHERE ea.exam_id = e.exam_id AND ea.student_id = $1)
         )
       ORDER BY e.start_time ASC`,
      [req.user.user_id, req.user.division]
    );

    const resultsRes = await pool.query(
      `SELECT r.*, e.exam_name, e.subject, e.exam_date, a.status AS attendance_status
       FROM results r
       JOIN exams e ON e.exam_id = r.exam_id
       LEFT JOIN attendance a ON a.exam_id = r.exam_id AND a.student_id = r.student_id
       WHERE r.student_id = $1
       ORDER BY e.exam_date DESC, r.result_id DESC`,
      [req.user.user_id]
    );

    const attendanceRes = await pool.query(
      `SELECT a.*, e.exam_name, e.subject, e.exam_date, es.start_time, es.end_time, es.status AS session_status
       FROM attendance a
       JOIN exams e ON e.exam_id = a.exam_id
       LEFT JOIN exam_sessions es ON es.exam_id = a.exam_id AND es.student_id = a.student_id
       WHERE a.student_id = $1
       ORDER BY a.marked_at DESC`,
      [req.user.user_id]
    );

    const notifRes = await pool.query(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25`,
      [req.user.user_id]
    );

    const now = Date.now();
    const exams = examsRes.rows.map((ex) => {
      const startMs = new Date(ex.start_time).getTime();
      const endMs = new Date(ex.end_time).getTime();
      const windowOpen = ex.status === 'active' && now >= startMs && now <= endMs;
      return { ...ex, window_open: windowOpen };
    });

    return res.json({
      serverTime: new Date().toISOString(),
      exams,
      results: resultsRes.rows,
      attendance: attendanceRes.rows,
      notifications: notifRes.rows,
    });
  } catch (err) {
    console.error('Student dashboard error:', err);
    return res.status(500).json({ error: 'Failed to load student dashboard.' });
  }
});

router.get('/exams/:examId/instructions', async (req, res) => {
  try {
    const examRes = await pool.query(
      `SELECT e.*,
              (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.exam_id)::int AS question_count
       FROM exams e WHERE e.exam_id = $1`,
      [req.params.examId]
    );
    if (examRes.rowCount === 0) return res.status(404).json({ error: 'Examination not found.' });
    const exam = examRes.rows[0];

    const assigned = await isStudentAssignedToExam(req.user, exam);
    if (!assigned) return res.status(403).json({ error: 'You are not assigned to this examination.' });

    const sessRes = await pool.query(
      `SELECT * FROM exam_sessions WHERE exam_id = $1 AND student_id = $2`,
      [exam.exam_id, req.user.user_id]
    );

    const now = Date.now();
    const startMs = new Date(exam.start_time).getTime();
    const endMs = new Date(exam.end_time).getTime();
    const windowOpen = exam.status === 'active' && now >= startMs && now <= endMs;

    return res.json({
      exam,
      session: sessRes.rows[0] || null,
      windowOpen,
      blockedReason: windowOpen ? null : 'Exam access is blocked until the examination is started.',
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Exam instructions error:', err);
    return res.status(500).json({ error: 'Failed to fetch exam instructions.' });
  }
});

router.post('/exams/:examId/start', async (req, res) => {
  const client = await pool.connect();
  const ip = getClientIp(req);
  try {
    await client.query('BEGIN');
    const examRes = await client.query(`SELECT * FROM exams WHERE exam_id = $1`, [req.params.examId]);
    if (examRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Examination not found.' });
    }
    const exam = examRes.rows[0];

    const assigned = await isStudentAssignedToExam(req.user, exam);
    if (!assigned) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'You are not assigned to this examination.' });
    }

    const existingRes = await client.query(
      `SELECT * FROM exam_sessions WHERE exam_id = $1 AND student_id = $2`,
      [exam.exam_id, req.user.user_id]
    );

    if (existingRes.rowCount > 0) {
      const existing = existingRes.rows[0];
      if (existing.status !== 'in_progress') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Examination already ${existing.status}.` });
      }
      const rem = computeRemainingSeconds(existing, exam);
      if (rem <= 0) {
        await finalizeAndScoreSession(client, existing, exam, 'auto_submitted', null);
        await client.query('COMMIT');
        return res.status(400).json({ error: 'Examination time has expired and your answers were auto-submitted.' });
      }
      await client.query('COMMIT');
      return res.json({ session: existing, remainingSeconds: rem });
    }

    const now = Date.now();
    const startMs = new Date(exam.start_time).getTime();
    const endMs = new Date(exam.end_time).getTime();
    if (exam.status !== 'active' || now < startMs || now > endMs) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: 'Exam access is blocked until the examination is started.',
      });
    }

    const sessRes = await client.query(
      `INSERT INTO exam_sessions (exam_id, student_id, start_time, status)
       VALUES ($1, $2, NOW(), 'in_progress')
       RETURNING *`,
      [exam.exam_id, req.user.user_id]
    );
    const session = sessRes.rows[0];

    await client.query(
      `INSERT INTO attendance (exam_id, student_id, status, marked_at)
       VALUES ($1, $2, 'Present', NOW())
       ON CONFLICT (exam_id, student_id) DO UPDATE SET status = 'Present', marked_at = NOW()`,
      [exam.exam_id, req.user.user_id]
    );

    await client.query(
      `INSERT INTO camera_monitoring (session_id, student_id, exam_id, camera_status, alert_type, notes)
       VALUES ($1, $2, $3, $4, 'none', $5)`,
      [
        session.session_id,
        req.user.user_id,
        exam.exam_id,
        exam.camera_monitoring_enabled ? 'active' : 'disabled',
        exam.camera_monitoring_enabled
          ? 'Camera monitoring active'
          : 'Camera monitoring disabled (ready for future integration)',
      ]
    );

    await client.query('COMMIT');
    await logAudit(req.user.user_id, 'EXAM_STARTED', `Started exam "${exam.exam_name}" (ID ${exam.exam_id})`, ip);

    const remainingSeconds = computeRemainingSeconds(session, exam);
    return res.status(201).json({ session, remainingSeconds });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Start exam error:', err);
    return res.status(500).json({ error: 'Failed to start examination.' });
  } finally {
    client.release();
  }
});

router.get('/sessions/:sessionId', async (req, res) => {
  const client = await pool.connect();
  try {
    const sessRes = await client.query(
      `SELECT * FROM exam_sessions WHERE session_id = $1 AND student_id = $2`,
      [req.params.sessionId, req.user.user_id]
    );
    if (sessRes.rowCount === 0) return res.status(404).json({ error: 'Exam session not found.' });
    const session = sessRes.rows[0];

    const examRes = await client.query(`SELECT * FROM exams WHERE exam_id = $1`, [session.exam_id]);
    const exam = examRes.rows[0];
    if (session.status === 'in_progress' && (exam.status !== 'active' || Date.now() < new Date(exam.start_time).getTime())) {
      return res.status(403).json({ error: 'Exam access is blocked until the examination is started.' });
    }

    const remainingSeconds = computeRemainingSeconds(session, exam);
    if (session.status === 'in_progress' && remainingSeconds <= 0) {
      await client.query('BEGIN');
      const resultSummary = await finalizeAndScoreSession(client, session, exam, 'auto_submitted', null);
      await client.query('COMMIT');
      return res.json({
        session: { ...session, status: 'auto_submitted' },
        exam,
        questions: [],
        answers: [],
        remainingSeconds: 0,
        autoSubmitted: true,
        resultSummary,
      });
    }

    const qRes = await client.query(
      `SELECT q.question_id, q.title, q.question_text, q.marks, q.question_type, q.difficulty,
              q.constraints, q.starter_code_c, q.starter_code_cpp, q.options, eq.question_order
       FROM exam_questions eq
       JOIN questions q ON q.question_id = eq.question_id
       WHERE eq.exam_id = $1
       ORDER BY eq.question_order ASC, q.question_id ASC`,
      [exam.exam_id]
    );

    const qIds = qRes.rows.map((q) => q.question_id);
    let tcRows = [];
    if (qIds.length > 0) {
      const tcRes = await client.query(
        `SELECT testcase_id, question_id, input_data, expected_output, is_hidden, tc_order
         FROM test_cases
         WHERE question_id = ANY($1::int[])
         ORDER BY tc_order ASC, testcase_id ASC`,
        [qIds]
      );
      tcRows = tcRes.rows;
    }

    const questions = qRes.rows.map((q) => {
      const allTcs = tcRows.filter((t) => t.question_id === q.question_id);
      const visibleTcs = allTcs.filter((t) => !t.is_hidden);
      return {
        ...q,
        sampleTestCases: visibleTcs,
        totalTestCaseCount: allTcs.length,
        hiddenTestCaseCount: allTcs.length - visibleTcs.length,
      };
    });

    const aRes = await client.query(
      `SELECT question_id, answer, language, testcases_passed, total_testcases, last_run_summary, marks_awarded, is_correct, submitted_at
       FROM answers WHERE session_id = $1`,
      [session.session_id]
    );

    return res.json({
      session,
      exam,
      questions,
      answers: aRes.rows,
      remainingSeconds,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Get session error:', err);
    return res.status(500).json({ error: 'Failed to load exam session.' });
  } finally {
    client.release();
  }
});

// Save draft code/answer
router.post('/sessions/:sessionId/answer', async (req, res) => {
  const { questionId, answer, language = 'cpp' } = req.body || {};
  if (!questionId) return res.status(400).json({ error: 'questionId is required.' });

  try {
    const sessRes = await pool.query(
      `SELECT es.*, e.duration, e.end_time, e.start_time, e.status AS exam_status
       FROM exam_sessions es
       JOIN exams e ON e.exam_id = es.exam_id
       WHERE es.session_id = $1 AND es.student_id = $2`,
      [req.params.sessionId, req.user.user_id]
    );
    if (sessRes.rowCount === 0) return res.status(404).json({ error: 'Session not found.' });
    const session = sessRes.rows[0];

    if (session.exam_status !== 'active' || Date.now() < new Date(session.start_time).getTime()) {
      return res.status(403).json({ error: 'Exam access is blocked until the examination is started.' });
    }

    if (session.status !== 'in_progress') {
      return res.status(400).json({ error: `Cannot save answer; session is ${session.status}.` });
    }

    await pool.query(
      `INSERT INTO answers (session_id, question_id, answer, language, submitted_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (session_id, question_id)
       DO UPDATE SET answer = EXCLUDED.answer, language = EXCLUDED.language, submitted_at = NOW()`,
      [session.session_id, questionId, answer ?? '', language === 'c' ? 'c' : 'cpp']
    );

    return res.json({ saved: true });
  } catch (err) {
    console.error('Save answer error:', err);
    return res.status(500).json({ error: 'Failed to save answer.' });
  }
});

// HackerRank-style Run & Test against visible + hidden test cases (allows retrying until time ends!)
router.post('/sessions/:sessionId/run', async (req, res) => {
  const { questionId, language = 'cpp', code = '', mode = 'all' } = req.body || {};
  if (!questionId) return res.status(400).json({ error: 'questionId is required.' });

  try {
    const sessRes = await pool.query(
      `SELECT es.*, e.duration, e.end_time, e.start_time, e.status AS exam_status
       FROM exam_sessions es
       JOIN exams e ON e.exam_id = es.exam_id
       WHERE es.session_id = $1 AND es.student_id = $2`,
      [req.params.sessionId, req.user.user_id]
    );
    if (sessRes.rowCount === 0) return res.status(404).json({ error: 'Session not found.' });
    const session = sessRes.rows[0];

    if (session.exam_status !== 'active' || Date.now() < new Date(session.start_time).getTime()) {
      return res.status(403).json({ error: 'Exam access is blocked until the examination is started.' });
    }

    if (session.status !== 'in_progress') {
      return res.status(400).json({ error: `Examination is already ${session.status}.` });
    }

    const rem = computeRemainingSeconds(session, { duration: session.duration, end_time: session.end_time });
    if (rem <= 0) {
      return res.status(400).json({ error: 'Time has expired for this examination.' });
    }

    const qRes = await pool.query(`SELECT * FROM questions WHERE question_id = $1`, [questionId]);
    if (qRes.rowCount === 0) return res.status(404).json({ error: 'Question not found.' });
    const question = qRes.rows[0];

    let tcQuery = `SELECT testcase_id, input_data, expected_output, is_hidden, tc_order
                   FROM test_cases WHERE question_id = $1`;
    if (mode === 'sample') {
      tcQuery += ` AND is_hidden = FALSE`;
    }
    tcQuery += ` ORDER BY tc_order ASC, testcase_id ASC`;

    const tcRes = await pool.query(tcQuery, [questionId]);
    const execSummary = await runCodeAgainstTestCases({
      language,
      code,
      testCases: tcRes.rows,
    });

    const cleanLang = language === 'c' ? 'c' : 'cpp';
    let marksAwarded = null;
    let isCorrect = null;

    if (mode === 'all' && execSummary.totalCount > 0) {
      marksAwarded = Number(((execSummary.passedCount / execSummary.totalCount) * Number(question.marks)).toFixed(2));
      isCorrect = execSummary.allPassed;
    }

    // Save latest code + test result summary while keeping the question open for retry!
    if (mode === 'all') {
      await pool.query(
        `INSERT INTO answers (
           session_id, question_id, answer, language, testcases_passed, total_testcases,
           last_run_summary, marks_awarded, is_correct, submitted_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (session_id, question_id)
         DO UPDATE SET
           answer = EXCLUDED.answer,
           language = EXCLUDED.language,
           testcases_passed = EXCLUDED.testcases_passed,
           total_testcases = EXCLUDED.total_testcases,
           last_run_summary = EXCLUDED.last_run_summary,
           marks_awarded = EXCLUDED.marks_awarded,
           is_correct = EXCLUDED.is_correct,
           submitted_at = NOW()`,
        [
          session.session_id,
          questionId,
          code,
          cleanLang,
          execSummary.passedCount,
          execSummary.totalCount,
          JSON.stringify(execSummary),
          marksAwarded ?? 0,
          Boolean(isCorrect),
        ]
      );
    } else {
      await pool.query(
        `INSERT INTO answers (session_id, question_id, answer, language, submitted_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (session_id, question_id)
         DO UPDATE SET answer = EXCLUDED.answer, language = EXCLUDED.language, submitted_at = NOW()`,
        [session.session_id, questionId, code, cleanLang]
      );
    }

    return res.json({
      ...execSummary,
      mode,
      marksAwarded,
      maxMarks: question.marks,
      canRetry: true,
    });
  } catch (err) {
    console.error('Code execution error:', err);
    return res.status(500).json({ error: 'Failed to compile or run code.' });
  }
});

router.post('/sessions/:sessionId/malpractice', async (req, res) => {
  const { eventType = 'tab_switch', details = '' } = req.body || {};
  const ip = getClientIp(req);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const sessRes = await client.query(
      `SELECT * FROM exam_sessions WHERE session_id = $1 AND student_id = $2 FOR UPDATE`,
      [req.params.sessionId, req.user.user_id]
    );
    if (sessRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Session not found.' });
    }
    const session = sessRes.rows[0];
    if (session.status !== 'in_progress') {
      await client.query('ROLLBACK');
      return res.json({ terminated: session.status === 'terminated', status: session.status });
    }

    const examRes = await client.query(`SELECT * FROM exams WHERE exam_id = $1`, [session.exam_id]);
    const exam = examRes.rows[0];
    if (session.status === 'in_progress' && (exam.status !== 'active' || Date.now() < new Date(exam.start_time).getTime())) {
      return res.status(403).json({ error: 'Exam access is blocked until the examination is started.' });
    }

    if (eventType === 'copy_paste_attempt') {
      await client.query(
        `INSERT INTO malpractice_events (session_id, student_id, exam_id, event_type, warning_number, action_taken, details)
         VALUES ($1, $2, $3, $4, $5, 'blocked_and_logged', $6)`,
        [session.session_id, req.user.user_id, exam.exam_id, eventType, session.warning_count, details || 'Copy/paste blocked']
      );
      await client.query('COMMIT');
      return res.json({
        terminated: false,
        eventType,
        message: 'Copy/paste is disabled in the answer editor during this examination. This attempt has been recorded.',
      });
    }

    const nextSwitch = session.tab_switch_count + 1;
    let warningMsg = '';
    let actionTaken = 'warning_issued';
    let terminated = false;
    let warningNumber = nextSwitch;

    if (nextSwitch === 1) {
      warningMsg = 'Warning 1: Please do not switch tabs during the examination. This activity has been recorded.';
    } else if (nextSwitch === 2) {
      warningMsg = 'Warning 2: Tab switching is not allowed. One more warning may lead to further action.';
    } else if (nextSwitch === 3) {
      warningMsg = 'Warning 3: Final warning. Further tab switching will close your examination.';
      actionTaken = 'final_warning_issued';
    } else {
      terminated = true;
      warningNumber = 4;
      actionTaken = 'exam_terminated';
      warningMsg = '4th tab switch detected. Your examination has been automatically terminated.';
    }

    await client.query(
      `UPDATE exam_sessions
       SET tab_switch_count = $1,
           warning_count = LEAST(3, $1)
       WHERE session_id = $2`,
      [nextSwitch, session.session_id]
    );

    await client.query(
      `INSERT INTO malpractice_events (session_id, student_id, exam_id, event_type, warning_number, action_taken, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [session.session_id, req.user.user_id, exam.exam_id, eventType, warningNumber, actionTaken, details || warningMsg]
    );

    if (terminated) {
      await finalizeAndScoreSession(client, session, exam, 'terminated', null);
      await client.query(
        `INSERT INTO notifications (user_id, exam_id, message, notification_type)
         VALUES ($1, $2, $3, 'security_alert')`,
        [
          req.user.user_id,
          exam.exam_id,
          `Security Alert: Your examination "${exam.exam_name}" was automatically terminated after 4 tab switches.`,
        ]
      );
    }

    await client.query('COMMIT');

    if (terminated) {
      await logAudit(req.user.user_id, 'EXAM_TERMINATED', `Exam "${exam.exam_name}" terminated on 4th tab switch`, ip);
    }

    return res.json({
      terminated,
      tabSwitchCount: nextSwitch,
      warningNumber,
      message: warningMsg,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Malpractice report error:', err);
    return res.status(500).json({ error: 'Failed to record monitoring event.' });
  } finally {
    client.release();
  }
});

router.post('/sessions/:sessionId/warning-5m', async (req, res) => {
  try {
    const sessRes = await pool.query(
      `SELECT es.exam_id, e.exam_name FROM exam_sessions es JOIN exams e ON e.exam_id = es.exam_id
       WHERE es.session_id = $1 AND es.student_id = $2`,
      [req.params.sessionId, req.user.user_id]
    );
    if (sessRes.rowCount === 0) return res.status(404).json({ error: 'Session not found.' });
    const { exam_id, exam_name } = sessRes.rows[0];

    const exists = await pool.query(
      `SELECT 1 FROM notifications WHERE user_id = $1 AND exam_id = $2 AND notification_type = 'warning_5m'`,
      [req.user.user_id, exam_id]
    );
    if (exists.rowCount === 0) {
      await createNotification(
        req.user.user_id,
        exam_id,
        `5-Minute Warning: Less than 5 minutes remaining in "${exam_name}".`,
        'warning_5m'
      );
    }
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to record 5-minute warning.' });
  }
});

router.post('/sessions/:sessionId/submit', async (req, res) => {
  const { autoSubmitted = false, answers = [] } = req.body || {};
  const ip = getClientIp(req);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const sessRes = await client.query(
      `SELECT * FROM exam_sessions WHERE session_id = $1 AND student_id = $2 FOR UPDATE`,
      [req.params.sessionId, req.user.user_id]
    );
    if (sessRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Session not found.' });
    }
    const session = sessRes.rows[0];
    if (session.status !== 'in_progress') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Session already ${session.status}.` });
    }

    for (const item of answers) {
      if (item && item.questionId) {
        await client.query(
          `INSERT INTO answers (session_id, question_id, answer, language, submitted_at)
           VALUES ($1, $2, $3, $4, NOW())
           ON CONFLICT (session_id, question_id)
           DO UPDATE SET answer = EXCLUDED.answer, language = COALESCE(EXCLUDED.language, answers.language), submitted_at = NOW()`,
          [session.session_id, item.questionId, item.answer ?? '', item.language === 'c' ? 'c' : 'cpp']
        );
      }
    }

    const examRes = await client.query(`SELECT * FROM exams WHERE exam_id = $1`, [session.exam_id]);
    const exam = examRes.rows[0];
    if (session.status === 'in_progress' && (exam.status !== 'active' || Date.now() < new Date(exam.start_time).getTime())) {
      return res.status(403).json({ error: 'Exam access is blocked until the examination is started.' });
    }
    const finalStatus = autoSubmitted ? 'auto_submitted' : 'submitted';
    const summary = await finalizeAndScoreSession(client, session, exam, finalStatus, null);

    await client.query('COMMIT');
    await logAudit(req.user.user_id, autoSubmitted ? 'EXAM_AUTO_SUBMITTED' : 'EXAM_SUBMITTED', `Submitted "${exam.exam_name}"`, ip);

    return res.json({
      message: autoSubmitted ? 'Time expired. Examination auto-submitted.' : 'Examination submitted successfully.',
      status: finalStatus,
      resultSummary: summary,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Submit exam error:', err);
    return res.status(500).json({ error: 'Failed to submit examination.' });
  } finally {
    client.release();
  }
});

router.post('/notifications/read', async (req, res) => {
  try {
    await pool.query(`UPDATE notifications SET read_status = TRUE WHERE user_id = $1`, [req.user.user_id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to update notifications.' });
  }
});

module.exports = router;
