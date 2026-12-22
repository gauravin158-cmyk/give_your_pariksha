const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db/pool');
const { authenticateApi, requireRole, getClientIp } = require('../middleware/auth');
const { logAudit } = require('../utils/audit');
const { validatePassword } = require('../utils/validators');

const router = express.Router();
router.use(authenticateApi, requireRole('Admin'));

const ALLOWED_TABLES = [
  'users',
  'roles',
  'login_attempts',
  'account_lockouts',
  'exams',
  'exam_assignments',
  'questions',
  'test_cases',
  'exam_questions',
  'exam_sessions',
  'answers',
  'attendance',
  'malpractice_events',
  'camera_monitoring',
  'notifications',
  'results',
  'audit_logs',
];

router.get('/dashboard', async (req, res) => {
  try {
    const [userCounts, loginStats, lockCount, examStats, malCount] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_users,
          COUNT(*) FILTER (WHERE r.role_name = 'Student')::int AS total_students,
          COUNT(*) FILTER (WHERE r.role_name = 'Faculty')::int AS total_faculty,
          COUNT(*) FILTER (WHERE r.role_name = 'Admin')::int AS total_admins,
          COUNT(*) FILTER (WHERE u.account_status = 'locked')::int AS locked_accounts,
          COUNT(*) FILTER (WHERE u.account_status = 'inactive')::int AS inactive_accounts
        FROM users u JOIN roles r ON r.role_id = u.role_id
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_login_attempts,
          COUNT(*) FILTER (WHERE status = 'success')::int AS successful_logins,
          COUNT(*) FILTER (WHERE status IN ('failed', 'locked_blocked'))::int AS failed_logins
        FROM login_attempts
      `),
      pool.query(`
        SELECT COUNT(*)::int AS active_lockouts
        FROM account_lockouts
        WHERE lockout_status = 'active' AND unlock_at > NOW()
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_exams,
          COUNT(*) FILTER (WHERE status = 'active')::int AS active_exams,
          COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_exams
        FROM exams
      `),
      pool.query(`SELECT COUNT(*)::int AS total_malpractice FROM malpractice_events`),
    ]);

    return res.json({
      summary: {
        ...userCounts.rows[0],
        ...loginStats.rows[0],
        ...lockCount.rows[0],
        ...examStats.rows[0],
        ...malCount.rows[0],
      },
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    return res.status(500).json({ error: 'Failed to load admin dashboard.' });
  }
});

// List all users with role and active lockout info
router.get('/users', async (req, res) => {
  try {
    const usersRes = await pool.query(`
      SELECT u.user_id, u.name, u.email, u.srn, u.division, u.account_status, u.failed_attempts, u.created_at,
             r.role_id, r.role_name,
             al.lockout_id, al.locked_at, al.unlock_at, al.lockout_status
      FROM users u
      JOIN roles r ON r.role_id = u.role_id
      LEFT JOIN LATERAL (
        SELECT lockout_id, locked_at, unlock_at, lockout_status
        FROM account_lockouts
        WHERE user_id = u.user_id AND lockout_status = 'active'
        ORDER BY locked_at DESC LIMIT 1
      ) al ON TRUE
      ORDER BY r.role_id ASC, u.user_id ASC
    `);
    const rolesRes = await pool.query(`SELECT * FROM roles ORDER BY role_id ASC`);
    return res.json({ users: usersRes.rows, roles: rolesRes.rows });
  } catch (err) {
    console.error('Admin users error:', err);
    return res.status(500).json({ error: 'Failed to load users.' });
  }
});

// Add Student / Faculty / Admin
router.post('/users', async (req, res) => {
  const { name, email, srn, division = 'CSE-A', password, role_name = 'Student' } = req.body || {};
  if (!name || !email || !password || !role_name) {
    return res.status(400).json({ error: 'Name, email, password, and role are required.' });
  }
  const pwdError = validatePassword(password);
  if (pwdError) {
    return res.status(400).json({ error: pwdError });
  }

  try {
    const roleRes = await pool.query(`SELECT role_id FROM roles WHERE role_name = $1`, [role_name]);
    if (roleRes.rowCount === 0) return res.status(400).json({ error: 'Invalid role.' });

    const hashed = await bcrypt.hash(password, 10);
    const ins = await pool.query(
      `INSERT INTO users (name, email, srn, division, password, role_id, account_status, failed_attempts)
       VALUES ($1, $2, $3, $4, $5, $6, 'active', 0)
       RETURNING user_id, name, email, srn, division, account_status`,
      [name.trim(), email.trim().toLowerCase(), srn ? srn.trim().toUpperCase() : null, division.trim(), hashed, roleRes.rows[0].role_id]
    );

    await logAudit(req.user.user_id, 'USER_CREATED', `Admin created ${role_name}: ${ins.rows[0].email}`, getClientIp(req));
    return res.status(201).json({ user: ins.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email or SRN already exists.' });
    }
    console.error('Admin create user error:', err);
    return res.status(500).json({ error: 'Failed to create user.' });
  }
});

// Update user details, role, or account status
router.put('/users/:userId', async (req, res) => {
  const { name, email, srn, division, role_name, account_status } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let roleId = null;
    if (role_name) {
      const rRes = await client.query(`SELECT role_id FROM roles WHERE role_name = $1`, [role_name]);
      if (rRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Invalid role_name.' });
      }
      roleId = rRes.rows[0].role_id;
    }

    const upd = await client.query(
      `UPDATE users SET
         name = COALESCE($1, name),
         email = COALESCE($2, email),
         srn = COALESCE($3, srn),
         division = COALESCE($4, division),
         role_id = COALESCE($5, role_id),
         account_status = COALESCE($6, account_status),
         failed_attempts = COALESCE($7, failed_attempts)
       WHERE user_id = $8
       RETURNING user_id, name, email, srn, division, account_status`,
      [
        name,
        email ? email.toLowerCase() : null,
        srn ? srn.toUpperCase() : null,
        division,
        roleId,
        account_status,
        account_status === 'active' ? 0 : null,
        req.params.userId,
      ]
    );

    if (upd.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found.' });
    }

    if (account_status === 'active') {
      await client.query(
        `UPDATE account_lockouts SET lockout_status = 'unlocked_by_admin', unlocked_by = $1
         WHERE user_id = $2 AND lockout_status = 'active'`,
        [req.user.user_id, req.params.userId]
      );
    }

    await client.query('COMMIT');
    await logAudit(req.user.user_id, 'USER_UPDATED', `Updated user ID ${req.params.userId}`, getClientIp(req));
    return res.json({ user: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Admin update user error:', err);
    return res.status(500).json({ error: 'Failed to update user.' });
  } finally {
    client.release();
  }
});

// Change or reset user password (Admin-only)
router.post('/users/:userId/reset-password', async (req, res) => {
  const { newPassword } = req.body || {};
  const pwdError = validatePassword(newPassword);
  if (pwdError) {
    return res.status(400).json({ error: pwdError });
  }
  try {
    const hashed = await bcrypt.hash(newPassword, 10);
    const upd = await pool.query(
      `UPDATE users SET password = $1 WHERE user_id = $2 RETURNING email, name`,
      [hashed, req.params.userId]
    );
    if (upd.rowCount === 0) return res.status(404).json({ error: 'User not found.' });

    await logAudit(req.user.user_id, 'PASSWORD_RESET', `Admin reset password for ${upd.rows[0].email}`, getClientIp(req));
    return res.json({ message: `Password updated for ${upd.rows[0].name}.` });
  } catch (err) {
    console.error('Password reset error:', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// Remove student or faculty
router.delete('/users/:userId', async (req, res) => {
  if (Number(req.params.userId) === req.user.user_id) {
    return res.status(400).json({ error: 'You cannot delete your own active Admin account.' });
  }
  try {
    const del = await pool.query(`DELETE FROM users WHERE user_id = $1 RETURNING email, name`, [req.params.userId]);
    if (del.rowCount === 0) return res.status(404).json({ error: 'User not found.' });
    await logAudit(req.user.user_id, 'USER_DELETED', `Admin removed user ${del.rows[0].email}`, getClientIp(req));
    return res.json({ message: `Removed user ${del.rows[0].name}.` });
  } catch (err) {
    console.error('Delete user error:', err);
    return res.status(500).json({ error: 'Failed to remove user.' });
  }
});

// Unlock account lockout
router.post('/lockouts/:lockoutId/unlock', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lockRes = await client.query(
      `UPDATE account_lockouts SET lockout_status = 'unlocked_by_admin', unlocked_by = $1
       WHERE lockout_id = $2 RETURNING user_id`,
      [req.user.user_id, req.params.lockoutId]
    );
    if (lockRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Lockout record not found.' });
    }
    const targetUserId = lockRes.rows[0].user_id;
    await client.query(
      `UPDATE users SET account_status = 'active', failed_attempts = 0 WHERE user_id = $1`,
      [targetUserId]
    );
    await client.query('COMMIT');
    await logAudit(req.user.user_id, 'ACCOUNT_UNLOCKED', `Admin unlocked user ID ${targetUserId}`, getClientIp(req));
    return res.json({ message: 'Account unlocked successfully.' });
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(500).json({ error: 'Failed to unlock account.' });
  } finally {
    client.release();
  }
});

// Security, Login Attempts, Lockouts, Exam & Malpractice Monitoring, Audit Logs
router.get('/security', async (req, res) => {
  try {
    const [attempts, perUserFailed, lockouts, examMonitoring, malpractice, audits] = await Promise.all([
      pool.query(`
        SELECT la.*, u.name, u.srn, r.role_name
        FROM login_attempts la
        LEFT JOIN users u ON u.user_id = la.user_id
        LEFT JOIN roles r ON r.role_id = u.role_id
        ORDER BY la.attempt_time DESC
        LIMIT 100
      `),
      pool.query(`
        SELECT u.user_id, u.name, u.email, u.srn, r.role_name, u.account_status, u.failed_attempts AS current_failed_streak,
               COUNT(la.attempt_id) FILTER (WHERE la.status IN ('failed', 'locked_blocked'))::int AS total_failed_history,
               COUNT(la.attempt_id) FILTER (WHERE la.status = 'success')::int AS total_success_history,
               MAX(la.attempt_time) AS last_attempt_at
        FROM users u
        JOIN roles r ON r.role_id = u.role_id
        LEFT JOIN login_attempts la ON la.user_id = u.user_id
        GROUP BY u.user_id, r.role_name
        ORDER BY total_failed_history DESC, u.failed_attempts DESC
      `),
      pool.query(`
        SELECT al.*, u.name, u.email, u.srn, r.role_name,
               GREATEST(0, EXTRACT(EPOCH FROM (al.unlock_at - NOW())))::int AS remaining_seconds
        FROM account_lockouts al
        JOIN users u ON u.user_id = al.user_id
        JOIN roles r ON r.role_id = u.role_id
        ORDER BY al.locked_at DESC
        LIMIT 50
      `),
      pool.query(`
        SELECT e.exam_id, e.exam_name, e.subject, e.status, e.exam_date, e.start_time, e.end_time,
               COUNT(DISTINCT es.session_id) FILTER (WHERE es.status = 'in_progress')::int AS attending_now,
               COUNT(DISTINCT a.attendance_id) FILTER (WHERE a.status = 'Present')::int AS attendance_count,
               COUNT(DISTINCT es.session_id) FILTER (WHERE es.status IN ('submitted', 'auto_submitted', 'evaluated'))::int AS submissions_count,
               COUNT(DISTINCT es.session_id) FILTER (WHERE es.status = 'terminated')::int AS terminated_count
        FROM exams e
        LEFT JOIN exam_sessions es ON es.exam_id = e.exam_id
        LEFT JOIN attendance a ON a.exam_id = e.exam_id
        GROUP BY e.exam_id
        ORDER BY e.start_time DESC
      `),
      pool.query(`
        SELECT me.*, u.name AS student_name, u.srn, e.exam_name, es.status AS session_status
        FROM malpractice_events me
        JOIN users u ON u.user_id = me.student_id
        JOIN exams e ON e.exam_id = me.exam_id
        LEFT JOIN exam_sessions es ON es.session_id = me.session_id
        ORDER BY me.event_time DESC
        LIMIT 100
      `),
      pool.query(`
        SELECT a.*, u.name AS actor_name, u.email AS actor_email, r.role_name AS actor_role
        FROM audit_logs a
        LEFT JOIN users u ON u.user_id = a.user_id
        LEFT JOIN roles r ON r.role_id = u.role_id
        ORDER BY a.timestamp DESC
        LIMIT 100
      `),
    ]);

    return res.json({
      loginAttempts: attempts.rows,
      perUserFailed: perUserFailed.rows,
      lockouts: lockouts.rows,
      examMonitoring: examMonitoring.rows,
      malpractice: malpractice.rows,
      auditLogs: audits.rows,
    });
  } catch (err) {
    console.error('Admin security error:', err);
    return res.status(500).json({ error: 'Failed to load security monitoring data.' });
  }
});

// Database Viewer: row counts for all tables
router.get('/database-summary', async (req, res) => {
  try {
    const counts = [];
    for (const tbl of ALLOWED_TABLES) {
      const r = await pool.query(`SELECT COUNT(*)::int AS count FROM ${tbl}`);
      counts.push({ table: tbl, count: r.rows[0].count });
    }
    return res.json({ tables: counts });
  } catch (err) {
    console.error('DB summary error:', err);
    return res.status(500).json({ error: 'Failed to fetch database summary.' });
  }
});

// Database Viewer: inspect rows of any table
router.get('/database/:tableName', async (req, res) => {
  const { tableName } = req.params;
  if (!ALLOWED_TABLES.includes(tableName)) {
    return res.status(400).json({ error: 'Invalid or non-whitelisted table name.' });
  }

  try {
    let queryText = `SELECT * FROM ${tableName} ORDER BY 1 DESC LIMIT 100`;
    if (tableName === 'users') {
      queryText = `SELECT user_id, name, email, srn, division, '***bcrypt_hash***' AS password, role_id, account_status, failed_attempts, created_at FROM users ORDER BY user_id ASC LIMIT 100`;
    }
    const result = await pool.query(queryText);
    const columns = result.fields.map((f) => f.name);
    return res.json({
      table: tableName,
      columns,
      rows: result.rows,
      totalReturned: result.rowCount,
    });
  } catch (err) {
    console.error('DB viewer query error:', err);
    return res.status(500).json({ error: `Failed to inspect table ${tableName}.` });
  }
});

module.exports = router;
