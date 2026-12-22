const express = require('express');
const pool = require('../db/pool');
const { authenticateApi, requireRole, getClientIp } = require('../middleware/auth');
const { logAudit, createNotification } = require('../utils/audit');
const { validateAssessmentSchedule } = require('../utils/validators');

const router = express.Router();
router.use(authenticateApi, requireRole('Faculty', 'Admin'));

router.get('/dashboard', async (req, res) => {
  try {
    const [examStats, sessionStats, malStats, pendingEval] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_exams,
          COUNT(*) FILTER (WHERE status = 'active')::int AS active_exams,
          COUNT(*) FILTER (WHERE status = 'scheduled')::int AS scheduled_exams,
          COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_exams
        FROM exams
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_sessions,
          COUNT(*) FILTER (WHERE status = 'in_progress')::int AS live_attending,
          COUNT(*) FILTER (WHERE status IN ('submitted', 'auto_submitted', 'evaluated'))::int AS submitted_count,
          COUNT(*) FILTER (WHERE status = 'terminated')::int AS terminated_count
        FROM exam_sessions
      `),
      pool.query(`SELECT COUNT(*)::int AS total_violations FROM malpractice_events`),
      pool.query(`SELECT COUNT(*)::int AS pending_evaluations FROM results WHERE result_status = 'pending'`),
    ]);

    return res.json({
      stats: {
        ...examStats.rows[0],
        ...sessionStats.rows[0],
        ...malStats.rows[0],
        ...pendingEval.rows[0],
      },
    });
  } catch (err) {
    console.error('Faculty dashboard error:', err);
    return res.status(500).json({ error: 'Failed to load faculty dashboard.' });
  }
});

router.get('/exams', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT e.*, u.name AS created_by_name,
             (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.exam_id)::int AS question_count,
             (SELECT COUNT(*) FROM exam_sessions es WHERE es.exam_id = e.exam_id)::int AS attempt_count,
             (SELECT COALESCE(ARRAY_AGG(ea.student_id), ARRAY[]::int[]) FROM exam_assignments ea WHERE ea.exam_id = e.exam_id) AS assigned_student_ids
      FROM exams e
      LEFT JOIN users u ON u.user_id = e.created_by
      ORDER BY e.start_time DESC
    `);
    return res.json({ exams: result.rows });
  } catch (err) {
    console.error('Faculty list exams error:', err);
    return res.status(500).json({ error: 'Failed to load examinations.' });
  }
});

router.post('/exams', async (req, res) => {
  const {
    exam_name,
    subject,
    instructions,
    exam_date,
    start_time,
    end_time,
    duration,
    maximum_marks,
    assigned_division = 'ALL',
    status = 'scheduled',
    copy_paste_restricted = true,
    camera_monitoring_enabled = false,
    studentIds = [],
  } = req.body || {};

  if (!exam_name || !subject || !exam_date || !start_time || !end_time || !duration || !maximum_marks) {
    return res.status(400).json({ error: 'All examination schedule and marks fields are required.' });
  }
  const schedErr = validateAssessmentSchedule({ duration, maximum_marks, start_time, end_time });
  if (schedErr) {
    return res.status(400).json({ error: schedErr });
  }

  const client = await pool.connect();
  const ip = getClientIp(req);
  try {
    await client.query('BEGIN');
    const examRes = await client.query(
      `INSERT INTO exams (
         exam_name, subject, instructions, exam_date, start_time, end_time,
         duration, maximum_marks, assigned_division, status,
         copy_paste_restricted, camera_monitoring_enabled, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        exam_name.trim(),
        subject.trim(),
        (instructions || 'Read all questions carefully. Tab switching is strictly monitored.').trim(),
        exam_date,
        start_time,
        end_time,
        Number(duration),
        Number(maximum_marks),
        assigned_division.trim() || 'ALL',
        status,
        Boolean(copy_paste_restricted),
        Boolean(camera_monitoring_enabled),
        req.user.user_id,
      ]
    );
    const exam = examRes.rows[0];

    if (Array.isArray(studentIds) && studentIds.length > 0) {
      for (const sid of studentIds) {
        await client.query(
          `INSERT INTO exam_assignments (exam_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [exam.exam_id, Number(sid)]
        );
      }
    }

    // Notify assigned students
    if (status === 'scheduled' || status === 'active') {
      const targetStudents = await client.query(
        `SELECT u.user_id FROM users u JOIN roles r ON r.role_id = u.role_id
         WHERE r.role_name = 'Student' AND u.account_status = 'active'
           AND ($1::varchar = 'ALL' OR u.division = $1::varchar OR EXISTS (SELECT 1 FROM exam_assignments ea WHERE ea.exam_id = $2 AND ea.student_id = u.user_id))`,
        [exam.assigned_division, exam.exam_id]
      );
      for (const st of targetStudents.rows) {
        await client.query(
          `INSERT INTO notifications (user_id, exam_id, message, notification_type)
           VALUES ($1, $2, $3, 'upcoming_exam')`,
          [st.user_id, exam.exam_id, `New Examination Scheduled: "${exam.exam_name}" (${exam.subject}).`]
        );
      }
    }

    await client.query('COMMIT');
    await logAudit(req.user.user_id, 'EXAM_CREATED', `Created exam "${exam.exam_name}" (ID ${exam.exam_id})`, ip);
    return res.status(201).json({ exam });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Create exam error:', err);
    return res.status(500).json({ error: 'Failed to create examination.' });
  } finally {
    client.release();
  }
});

router.put('/exams/:examId', async (req, res) => {
  const {
    exam_name,
    subject,
    instructions,
    exam_date,
    start_time,
    end_time,
    duration,
    maximum_marks,
    assigned_division,
    status,
    copy_paste_restricted,
    camera_monitoring_enabled,
    studentIds,
  } = req.body || {};

  const client = await pool.connect();
  const ip = getClientIp(req);
  try {
    await client.query('BEGIN');
    const currentExamRes = await client.query(`SELECT duration, maximum_marks, start_time, end_time FROM exams WHERE exam_id = $1`, [req.params.examId]);
    if (currentExamRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Examination not found.' });
    }
    const cur = currentExamRes.rows[0];
    const schedErr = validateAssessmentSchedule({
      duration: duration !== undefined ? duration : cur.duration,
      maximum_marks: maximum_marks !== undefined ? maximum_marks : cur.maximum_marks,
      start_time: start_time || cur.start_time,
      end_time: end_time || cur.end_time,
    });
    if (schedErr) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: schedErr });
    }

    const upd = await client.query(
      `UPDATE exams SET
         exam_name = COALESCE($1, exam_name),
         subject = COALESCE($2, subject),
         instructions = COALESCE($3, instructions),
         exam_date = COALESCE($4, exam_date),
         start_time = COALESCE($5, start_time),
         end_time = COALESCE($6, end_time),
         duration = COALESCE($7, duration),
         maximum_marks = COALESCE($8, maximum_marks),
         assigned_division = COALESCE($9, assigned_division),
         status = COALESCE($10, status),
         copy_paste_restricted = COALESCE($11, copy_paste_restricted),
         camera_monitoring_enabled = COALESCE($12, camera_monitoring_enabled)
       WHERE exam_id = $13
       RETURNING *`,
      [
        exam_name,
        subject,
        instructions,
        exam_date,
        start_time,
        end_time,
        duration !== undefined ? Number(duration) : null,
        maximum_marks !== undefined ? Number(maximum_marks) : null,
        assigned_division,
        status,
        copy_paste_restricted,
        camera_monitoring_enabled,
        req.params.examId,
      ]
    );
    if (upd.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Examination not found.' });
    }

    if (Array.isArray(studentIds)) {
      await client.query(`DELETE FROM exam_assignments WHERE exam_id = $1`, [req.params.examId]);
      for (const sid of studentIds) {
        await client.query(
          `INSERT INTO exam_assignments (exam_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [req.params.examId, Number(sid)]
        );
      }
    }

    await client.query('COMMIT');
    await logAudit(req.user.user_id, 'EXAM_UPDATED', `Updated exam ID ${req.params.examId}`, ip);
    return res.json({ exam: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Update exam error:', err);
    return res.status(500).json({ error: 'Failed to update examination.' });
  } finally {
    client.release();
  }
});

router.delete('/exams/:examId', async (req, res) => {
  try {
    const del = await pool.query(`DELETE FROM exams WHERE exam_id = $1 RETURNING exam_name`, [req.params.examId]);
    if (del.rowCount === 0) return res.status(404).json({ error: 'Examination not found.' });
    await logAudit(req.user.user_id, 'EXAM_DELETED', `Deleted exam "${del.rows[0].exam_name}"`, getClientIp(req));
    return res.json({ message: 'Examination deleted.' });
  } catch (err) {
    console.error('Delete exam error:', err);
    return res.status(500).json({ error: 'Failed to delete examination.' });
  }
});

// Questions & Test Cases for an exam
router.get('/exams/:examId/questions', async (req, res) => {
  try {
    const qRes = await pool.query(
      `SELECT q.*, eq.question_order
       FROM exam_questions eq
       JOIN questions q ON q.question_id = eq.question_id
       WHERE eq.exam_id = $1
       ORDER BY eq.question_order ASC, q.question_id ASC`,
      [req.params.examId]
    );
    const qIds = qRes.rows.map((q) => q.question_id);
    let tcRows = [];
    if (qIds.length > 0) {
      const tcRes = await pool.query(
        `SELECT * FROM test_cases WHERE question_id = ANY($1::int[]) ORDER BY tc_order ASC, testcase_id ASC`,
        [qIds]
      );
      tcRows = tcRes.rows;
    }
    const questions = qRes.rows.map((q) => ({
      ...q,
      testCases: tcRows.filter((t) => t.question_id === q.question_id),
    }));
    return res.json({ questions });
  } catch (err) {
    console.error('Load questions error:', err);
    return res.status(500).json({ error: 'Failed to load questions.' });
  }
});

router.post('/exams/:examId/questions', async (req, res) => {
  const {
    title = '',
    question_text,
    marks,
    question_type = 'coding',
    difficulty = 'Medium',
    constraints = '',
    starter_code_c = '',
    starter_code_cpp = '',
    options = null,
    correct_answer = '',
    testCases = [],
  } = req.body || {};
  if (!question_text || !marks) {
    return res.status(400).json({ error: 'Question statement and marks are required.' });
  }
  if (Number(marks) <= 0 || Number(marks) > 100) {
    return res.status(400).json({ error: 'Question marks must be between 1 and 100.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const examCheck = await client.query(`SELECT subject FROM exams WHERE exam_id = $1`, [req.params.examId]);
    if (examCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Examination not found.' });
    }

    let formattedOptions = null;
    if (question_type === 'mcq' && Array.isArray(options)) {
      formattedOptions = JSON.stringify(options.filter((o) => String(o).trim() !== ''));
    } else if (question_type === 'true_false') {
      formattedOptions = JSON.stringify(['True', 'False']);
    }

    const qRes = await client.query(
      `INSERT INTO questions (
         title, question_text, marks, question_type, difficulty, constraints,
         starter_code_c, starter_code_cpp, options, correct_answer, subject, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        title ? title.trim() : question_text.trim().slice(0, 80),
        question_text.trim(),
        Number(marks),
        question_type,
        difficulty,
        constraints ? constraints.trim() : null,
        starter_code_c || null,
        starter_code_cpp || null,
        formattedOptions,
        correct_answer ? String(correct_answer).trim() : null,
        examCheck.rows[0].subject,
        req.user.user_id,
      ]
    );
    const question = qRes.rows[0];

    if (Array.isArray(testCases) && testCases.length > 0) {
      for (let idx = 0; idx < testCases.length; idx++) {
        const tc = testCases[idx];
        await client.query(
          `INSERT INTO test_cases (question_id, input_data, expected_output, is_hidden, tc_order)
           VALUES ($1, $2, $3, $4, $5)`,
          [question.question_id, String(tc.input_data ?? ''), String(tc.expected_output ?? ''), Boolean(tc.is_hidden), idx + 1]
        );
      }
    }

    const ordRes = await client.query(
      `SELECT COALESCE(MAX(question_order), 0) + 1 AS next_order FROM exam_questions WHERE exam_id = $1`,
      [req.params.examId]
    );

    await client.query(
      `INSERT INTO exam_questions (exam_id, question_id, question_order) VALUES ($1, $2, $3)`,
      [req.params.examId, question.question_id, ordRes.rows[0].next_order]
    );

    await client.query('COMMIT');
    await logAudit(req.user.user_id, 'QUESTION_ADDED', `Added question ID ${question.question_id} with ${testCases.length || 0} test cases`, getClientIp(req));
    return res.status(201).json({ question });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Add question error:', err);
    return res.status(500).json({ error: 'Failed to add question.' });
  } finally {
    client.release();
  }
});

router.put('/questions/:questionId', async (req, res) => {
  const {
    title,
    question_text,
    marks,
    question_type,
    difficulty,
    constraints,
    starter_code_c,
    starter_code_cpp,
    options,
    correct_answer,
    testCases,
  } = req.body || {};

  if (marks !== undefined && marks !== null && (Number(marks) <= 0 || Number(marks) > 100)) {
    return res.status(400).json({ error: 'Question marks must be between 1 and 100.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let formattedOptions = options;
    if (question_type === 'true_false') {
      formattedOptions = JSON.stringify(['True', 'False']);
    } else if (Array.isArray(options)) {
      formattedOptions = JSON.stringify(options.filter((o) => String(o).trim() !== ''));
    }

    const upd = await client.query(
      `UPDATE questions SET
         title = COALESCE($1, title),
         question_text = COALESCE($2, question_text),
         marks = COALESCE($3, marks),
         question_type = COALESCE($4, question_type),
         difficulty = COALESCE($5, difficulty),
         constraints = COALESCE($6, constraints),
         starter_code_c = COALESCE($7, starter_code_c),
         starter_code_cpp = COALESCE($8, starter_code_cpp),
         options = COALESCE($9, options),
         correct_answer = COALESCE($10, correct_answer)
       WHERE question_id = $11
       RETURNING *`,
      [
        title,
        question_text,
        marks ? Number(marks) : null,
        question_type,
        difficulty,
        constraints,
        starter_code_c,
        starter_code_cpp,
        formattedOptions,
        correct_answer,
        req.params.questionId,
      ]
    );
    if (upd.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Question not found.' });
    }

    if (Array.isArray(testCases)) {
      await client.query(`DELETE FROM test_cases WHERE question_id = $1`, [req.params.questionId]);
      for (let idx = 0; idx < testCases.length; idx++) {
        const tc = testCases[idx];
        await client.query(
          `INSERT INTO test_cases (question_id, input_data, expected_output, is_hidden, tc_order)
           VALUES ($1, $2, $3, $4, $5)`,
          [req.params.questionId, String(tc.input_data ?? ''), String(tc.expected_output ?? ''), Boolean(tc.is_hidden), idx + 1]
        );
      }
    }

    await client.query('COMMIT');
    await logAudit(req.user.user_id, 'QUESTION_UPDATED', `Updated question ID ${req.params.questionId}`, getClientIp(req));
    return res.json({ question: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Edit question error:', err);
    return res.status(500).json({ error: 'Failed to update question.' });
  } finally {
    client.release();
  }
});

router.delete('/exams/:examId/questions/:questionId', async (req, res) => {
  try {
    await pool.query(
      `DELETE FROM exam_questions WHERE exam_id = $1 AND question_id = $2`,
      [req.params.examId, req.params.questionId]
    );
    await logAudit(req.user.user_id, 'QUESTION_REMOVED', `Removed question ${req.params.questionId} from exam ${req.params.examId}`, getClientIp(req));
    return res.json({ message: 'Question removed from examination.' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete question.' });
  }
});

// Registered students (read-only for Faculty)
router.get('/students', async (req, res) => {
  try {
    const resStudents = await pool.query(`
      SELECT u.user_id, u.name, u.email, u.srn, u.division, u.account_status, u.created_at
      FROM users u
      JOIN roles r ON r.role_id = u.role_id
      WHERE r.role_name = 'Student'
      ORDER BY u.division ASC, u.srn ASC
    `);
    return res.json({ students: resStudents.rows });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch students.' });
  }
});

// Attendance & Submissions across exams
router.get('/submissions', async (req, res) => {
  const { examId } = req.query;
  try {
    const params = [];
    let where = '';
    if (examId) {
      params.push(Number(examId));
      where = 'WHERE es.exam_id = $1';
    }
    const result = await pool.query(
      `SELECT es.session_id, es.exam_id, es.student_id, es.start_time, es.end_time, es.status AS session_status,
              es.tab_switch_count, es.warning_count,
              e.exam_name, e.subject, e.maximum_marks,
              u.name AS student_name, u.srn, u.division,
              a.status AS attendance_status, a.marked_at,
              r.result_id, r.marks, r.percentage, r.questions_passed, r.total_questions, r.result_status
       FROM exam_sessions es
       JOIN exams e ON e.exam_id = es.exam_id
       JOIN users u ON u.user_id = es.student_id
       LEFT JOIN attendance a ON a.exam_id = es.exam_id AND a.student_id = es.student_id
       LEFT JOIN results r ON r.exam_id = es.exam_id AND r.student_id = es.student_id
       ${where}
       ORDER BY es.start_time DESC`,
      params
    );
    return res.json({ submissions: result.rows });
  } catch (err) {
    console.error('Submissions fetch error:', err);
    return res.status(500).json({ error: 'Failed to load submissions.' });
  }
});

router.get('/sessions/:sessionId/answers', async (req, res) => {
  try {
    const sessRes = await pool.query(
      `SELECT es.*, e.exam_name, e.subject, e.maximum_marks, u.name AS student_name, u.srn, u.division
       FROM exam_sessions es
       JOIN exams e ON e.exam_id = es.exam_id
       JOIN users u ON u.user_id = es.student_id
       WHERE es.session_id = $1`,
      [req.params.sessionId]
    );
    if (sessRes.rowCount === 0) return res.status(404).json({ error: 'Session not found.' });
    const session = sessRes.rows[0];

    const qaRes = await pool.query(
      `SELECT q.question_id, q.title, q.question_text, q.marks AS max_marks, q.question_type, q.correct_answer,
              ans.answer_id, ans.answer, ans.language, ans.testcases_passed, ans.total_testcases,
              ans.marks_awarded, ans.is_correct, ans.submitted_at
       FROM exam_questions eq
       JOIN questions q ON q.question_id = eq.question_id
       LEFT JOIN answers ans ON ans.question_id = q.question_id AND ans.session_id = $1
       WHERE eq.exam_id = $2
       ORDER BY eq.question_order ASC`,
      [session.session_id, session.exam_id]
    );

    const resRow = await pool.query(
      `SELECT * FROM results WHERE exam_id = $1 AND student_id = $2`,
      [session.exam_id, session.student_id]
    );

    return res.json({
      session,
      questionsAndAnswers: qaRes.rows,
      result: resRow.rows[0] || null,
    });
  } catch (err) {
    console.error('Session answers error:', err);
    return res.status(500).json({ error: 'Failed to load session answers.' });
  }
});

// Evaluate / manage results
router.post('/sessions/:sessionId/evaluate', async (req, res) => {
  const { grades = [], result_status } = req.body || {};
  const client = await pool.connect();
  const ip = getClientIp(req);

  try {
    await client.query('BEGIN');
    const sessRes = await client.query(
      `SELECT es.*, e.maximum_marks, e.exam_name
       FROM exam_sessions es JOIN exams e ON e.exam_id = es.exam_id
       WHERE es.session_id = $1`,
      [req.params.sessionId]
    );
    if (sessRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Session not found.' });
    }
    const session = sessRes.rows[0];

    const qaInfoRes = await client.query(
      `SELECT q.question_id, q.marks AS max_marks
       FROM exam_questions eq
       JOIN questions q ON q.question_id = eq.question_id
       WHERE eq.exam_id = $1`,
      [session.exam_id]
    );
    const maxMarksMap = {};
    for (const row of qaInfoRes.rows) {
      maxMarksMap[row.question_id] = Number(row.max_marks);
    }

    for (const g of grades) {
      if (!g.question_id) continue;
      const awarded = Number(g.marks_awarded ?? 0);
      if (!Number.isFinite(awarded) || awarded < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Marks awarded cannot be negative.' });
      }
      const qMax = maxMarksMap[Number(g.question_id)];
      if (qMax !== undefined && awarded > qMax) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Marks awarded (${awarded}) cannot exceed question maximum (${qMax}).` });
      }
    }

    for (const g of grades) {
      if (!g.question_id) continue;
      const awarded = Number(g.marks_awarded || 0);
      const isCorrect = awarded > 0;
      await client.query(
        `INSERT INTO answers (session_id, question_id, answer, marks_awarded, is_correct, submitted_at)
         VALUES ($1, $2, '', $3, $4, NOW())
         ON CONFLICT (session_id, question_id)
         DO UPDATE SET marks_awarded = EXCLUDED.marks_awarded, is_correct = EXCLUDED.is_correct`,
        [session.session_id, g.question_id, awarded, isCorrect]
      );
    }

    const sumRes = await client.query(
      `SELECT COALESCE(SUM(marks_awarded), 0)::numeric AS total_marks,
              COUNT(*) FILTER (WHERE is_correct = true)::int AS passed_count
       FROM answers WHERE session_id = $1`,
      [session.session_id]
    );
    const totalQRes = await client.query(
      `SELECT COUNT(*)::int AS total_q FROM exam_questions WHERE exam_id = $1`,
      [session.exam_id]
    );

    const totalMarks = Number(sumRes.rows[0].total_marks);
    if (totalMarks > 100) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Total graded marks (${totalMarks}) must be less than or equal to 100.` });
    }
    const maxMarks = Number(session.maximum_marks) || 1;
    const pct = Number(((totalMarks / maxMarks) * 100).toFixed(2));
    const computedStatus =
      result_status ||
      (session.status === 'terminated' ? 'terminated' : pct >= 40 ? 'pass' : 'fail');

    await client.query(
      `INSERT INTO results (
         exam_id, student_id, marks, maximum_marks, percentage,
         questions_passed, total_questions, result_status, evaluated_by, evaluated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       ON CONFLICT (exam_id, student_id)
       DO UPDATE SET
         marks = EXCLUDED.marks,
         percentage = EXCLUDED.percentage,
         questions_passed = EXCLUDED.questions_passed,
         total_questions = EXCLUDED.total_questions,
         result_status = EXCLUDED.result_status,
         evaluated_by = EXCLUDED.evaluated_by,
         evaluated_at = NOW()`,
      [
        session.exam_id,
        session.student_id,
        totalMarks,
        session.maximum_marks,
        pct,
        sumRes.rows[0].passed_count,
        totalQRes.rows[0].total_q,
        computedStatus,
        req.user.user_id,
      ]
    );

    if (session.status !== 'terminated') {
      await client.query(`UPDATE exam_sessions SET status = 'evaluated' WHERE session_id = $1`, [session.session_id]);
    }

    await client.query('COMMIT');

    await createNotification(
      session.student_id,
      session.exam_id,
      `Result Published: "${session.exam_name}" — ${totalMarks}/${session.maximum_marks} (${pct}%).`,
      'result_available'
    );
    await logAudit(req.user.user_id, 'RESULT_EVALUATED', `Evaluated session ${session.session_id} (${totalMarks}/${session.maximum_marks})`, ip);

    return res.json({ message: 'Evaluation saved and result published.', totalMarks, percentage: pct, result_status: computedStatus });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Evaluate error:', err);
    return res.status(500).json({ error: 'Failed to evaluate submission.' });
  } finally {
    client.release();
  }
});

// Malpractice & Monitoring reports
router.get('/malpractice', async (req, res) => {
  try {
    const eventsRes = await pool.query(`
      SELECT me.*, u.name AS student_name, u.srn, u.division,
             e.exam_name, e.subject,
             es.tab_switch_count, es.warning_count, es.status AS session_status,
             (es.status = 'terminated') AS is_terminated
      FROM malpractice_events me
      JOIN users u ON u.user_id = me.student_id
      JOIN exams e ON e.exam_id = me.exam_id
      LEFT JOIN exam_sessions es ON es.session_id = me.session_id
      ORDER BY me.event_time DESC
    `);

    const summaryRes = await pool.query(`
      SELECT es.session_id, u.name AS student_name, u.srn, u.division,
             e.exam_id, e.exam_name, es.tab_switch_count, es.warning_count,
             es.status AS session_status, (es.status = 'terminated') AS is_terminated,
             MAX(me.event_time) AS last_violation_at
      FROM exam_sessions es
      JOIN users u ON u.user_id = es.student_id
      JOIN exams e ON e.exam_id = es.exam_id
      LEFT JOIN malpractice_events me ON me.session_id = es.session_id
      WHERE es.tab_switch_count > 0 OR es.warning_count > 0 OR es.status = 'terminated'
      GROUP BY es.session_id, u.name, u.srn, u.division, e.exam_id, e.exam_name
      ORDER BY is_terminated DESC, es.tab_switch_count DESC
    `);

    const cameraRes = await pool.query(`
      SELECT cm.*, u.name AS student_name, u.srn, e.exam_name
      FROM camera_monitoring cm
      JOIN users u ON u.user_id = cm.student_id
      JOIN exams e ON e.exam_id = cm.exam_id
      ORDER BY cm.detected_at DESC
      LIMIT 50
    `);

    return res.json({
      events: eventsRes.rows,
      studentSummaries: summaryRes.rows,
      cameraMonitoring: cameraRes.rows,
    });
  } catch (err) {
    console.error('Malpractice report error:', err);
    return res.status(500).json({ error: 'Failed to load malpractice reports.' });
  }
});

// Examination reports
router.get('/reports', async (req, res) => {
  try {
    const reportRes = await pool.query(`
      SELECT e.exam_id, e.exam_name, e.subject, e.exam_date, e.maximum_marks, e.status, e.assigned_division,
             COUNT(DISTINCT a.attendance_id) FILTER (WHERE a.status = 'Present')::int AS present_count,
             COUNT(DISTINCT es.session_id)::int AS total_attempts,
             COUNT(DISTINCT es.session_id) FILTER (WHERE es.status = 'terminated')::int AS terminated_count,
             COALESCE(ROUND(AVG(r.marks), 2), 0) AS average_marks,
             COALESCE(ROUND(AVG(r.percentage), 2), 0) AS average_percentage,
             COUNT(DISTINCT r.result_id) FILTER (WHERE r.result_status = 'pass')::int AS pass_count,
             COUNT(DISTINCT r.result_id) FILTER (WHERE r.result_status IN ('fail', 'terminated'))::int AS fail_count
      FROM exams e
      LEFT JOIN attendance a ON a.exam_id = e.exam_id
      LEFT JOIN exam_sessions es ON es.exam_id = e.exam_id
      LEFT JOIN results r ON r.exam_id = e.exam_id
      GROUP BY e.exam_id
      ORDER BY e.exam_date DESC, e.exam_id DESC
    `);
    return res.json({ reports: reportRes.rows });
  } catch (err) {
    console.error('Reports error:', err);
    return res.status(500).json({ error: 'Failed to generate examination reports.' });
  }
});

module.exports = router;
