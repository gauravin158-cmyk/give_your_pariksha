const pool = require('../db/pool');

async function logAudit(userId, action, details, ipAddress = '127.0.0.1') {
  try {
    await pool.query(
      `INSERT INTO audit_logs (user_id, action, details, ip_address) VALUES ($1, $2, $3, $4)`,
      [userId || null, action, details || null, ipAddress]
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

async function createNotification(userId, examId, message, notificationType = 'general') {
  try {
    await pool.query(
      `INSERT INTO notifications (user_id, exam_id, message, notification_type)
       VALUES ($1, $2, $3, $4)`,
      [userId, examId || null, message, notificationType]
    );
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}

/**
 * Generates dynamic 15-minute reminder and exam-starting notifications
 * for a student based on their division or explicit assignments.
 */
async function syncStudentExamNotifications(student) {
  try {
    const examsRes = await pool.query(
      `SELECT e.exam_id, e.exam_name, e.start_time, e.end_time, e.status
       FROM exams e
       WHERE e.status IN ('scheduled', 'active')
         AND (
           e.assigned_division = 'ALL'
           OR e.assigned_division = $1
           OR EXISTS (SELECT 1 FROM exam_assignments ea WHERE ea.exam_id = e.exam_id AND ea.student_id = $2)
         )`,
      [student.division, student.user_id]
    );

    const now = Date.now();
    for (const exam of examsRes.rows) {
      const startMs = new Date(exam.start_time).getTime();
      const endMs = new Date(exam.end_time).getTime();
      const minsToStart = (startMs - now) / 60000;

      if (minsToStart > 0 && minsToStart <= 15) {
        const exists = await pool.query(
          `SELECT 1 FROM notifications WHERE user_id = $1 AND exam_id = $2 AND notification_type = 'reminder_15m'`,
          [student.user_id, exam.exam_id]
        );
        if (exists.rowCount === 0) {
          await createNotification(
            student.user_id,
            exam.exam_id,
            `15-Minute Reminder: "${exam.exam_name}" starts in ${Math.ceil(minsToStart)} minute(s).`,
            'reminder_15m'
          );
        }
      } else if (now >= startMs && now <= endMs) {
        const exists = await pool.query(
          `SELECT 1 FROM notifications WHERE user_id = $1 AND exam_id = $2 AND notification_type = 'exam_starting'`,
          [student.user_id, exam.exam_id]
        );
        if (exists.rowCount === 0) {
          await createNotification(
            student.user_id,
            exam.exam_id,
            `Examination Live: "${exam.exam_name}" is open now. You may start your test.`,
            'exam_starting'
          );
        }
      }
    }
  } catch (err) {
    console.error('Sync student notifications error:', err.message);
  }
}

module.exports = {
  logAudit,
  createNotification,
  syncStudentExamNotifications,
};
