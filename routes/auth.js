const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db/pool');
const {
  COOKIE_NAME,
  getClientIp,
  signUserToken,
  resolveUserFromRequest,
} = require('../middleware/auth');
const { logAudit, createNotification } = require('../utils/audit');
const { validatePassword } = require('../utils/validators');

const router = express.Router();

const MAX_FAILED_BEFORE_LOCK = Number(process.env.MAX_FAILED_LOGINS || 3); // Lock on 4th failed attempt (> 3)
const LOCKOUT_HOURS = Number(process.env.LOCKOUT_HOURS || 24);

// Student self-registration
router.post('/register', async (req, res) => {
  const { name, email, srn, division, password } = req.body || {};
  const ip = getClientIp(req);

  if (!name || !email || !srn || !password) {
    return res.status(400).json({ error: 'Name, email, SRN, and password are required.' });
  }
  const pwdError = validatePassword(password);
  if (pwdError) {
    return res.status(400).json({ error: pwdError });
  }

  try {
    const existing = await pool.query(
      `SELECT user_id FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(srn) = LOWER($2)`,
      [email.trim(), srn.trim()]
    );
    if (existing.rowCount > 0) {
      return res.status(409).json({ error: 'An account with this Email or SRN already exists.' });
    }

    const roleRes = await pool.query(`SELECT role_id FROM roles WHERE role_name = 'Student'`);
    if (roleRes.rowCount === 0) {
      return res.status(500).json({ error: 'Student role is not configured.' });
    }

    const hashed = await bcrypt.hash(password, 10);
    const insertRes = await pool.query(
      `INSERT INTO users (name, email, srn, division, password, role_id, account_status, failed_attempts)
       VALUES ($1, $2, $3, $4, $5, $6, 'active', 0)
       RETURNING user_id, name, email, srn, division, account_status`,
      [name.trim(), email.trim().toLowerCase(), srn.trim().toUpperCase(), (division || 'CSE-A').trim(), hashed, roleRes.rows[0].role_id]
    );

    const newUser = insertRes.rows[0];
    await logAudit(newUser.user_id, 'STUDENT_REGISTERED', `Self-registered student ${newUser.srn}`, ip);
    await createNotification(
      newUser.user_id,
      null,
      `Welcome to Pariksha, ${newUser.name}! Check your dashboard for upcoming examinations.`,
      'general'
    );

    return res.status(201).json({
      message: 'Registration successful! You can now log in.',
      user: newUser,
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to register student.' });
  }
});

// Login with per-account 4th-attempt 24-hour lockout
router.post('/login', async (req, res) => {
  const { identifier, password } = req.body || {};
  const ip = getClientIp(req);

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email/SRN and password are required.' });
  }

  const cleanId = String(identifier).trim();

  try {
    const userRes = await pool.query(
      `SELECT u.*, r.role_name
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE LOWER(u.email) = LOWER($1) OR LOWER(u.srn) = LOWER($1)`,
      [cleanId]
    );

    if (userRes.rowCount === 0) {
      await pool.query(
        `INSERT INTO login_attempts (user_id, identifier, status, ip_address, failed_attempt_count, reason)
         VALUES (NULL, $1, 'failed', $2, 1, 'Account not found')`,
        [cleanId, ip]
      );
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const user = userRes.rows[0];

    if (user.account_status === 'inactive') {
      await pool.query(
        `INSERT INTO login_attempts (user_id, identifier, status, ip_address, failed_attempt_count, reason)
         VALUES ($1, $2, 'failed', $3, $4, 'Account deactivated by Administrator')`,
        [user.user_id, cleanId, ip, user.failed_attempts]
      );
      return res.status(403).json({ error: 'Account is deactivated. Please contact the Administrator.' });
    }

    // Check active lockout for THIS specific user
    const lockRes = await pool.query(
      `SELECT * FROM account_lockouts
       WHERE user_id = $1 AND lockout_status = 'active'
       ORDER BY locked_at DESC LIMIT 1`,
      [user.user_id]
    );

    if (lockRes.rowCount > 0) {
      const lock = lockRes.rows[0];
      const now = Date.now();
      const unlockMs = new Date(lock.unlock_at).getTime();

      if (unlockMs > now) {
        const remainingSeconds = Math.max(1, Math.ceil((unlockMs - now) / 1000));
        await pool.query(
          `INSERT INTO login_attempts (user_id, identifier, status, ip_address, failed_attempt_count, reason)
           VALUES ($1, $2, 'locked_blocked', $3, $4, 'Login blocked while account is locked')`,
          [user.user_id, cleanId, ip, user.failed_attempts]
        );
        return res.status(423).json({
          locked: true,
          error: 'Account Locked',
          unlockAt: lock.unlock_at,
          remainingSeconds,
        });
      } else {
        // Lockout duration expired -> automatically restore active status
        await pool.query(`UPDATE account_lockouts SET lockout_status = 'expired' WHERE lockout_id = $1`, [lock.lockout_id]);
        await pool.query(`UPDATE users SET account_status = 'active', failed_attempts = 0 WHERE user_id = $1`, [user.user_id]);
        user.account_status = 'active';
        user.failed_attempts = 0;
      }
    }

    const validPassword = await bcrypt.compare(password, user.password);

    if (!validPassword) {
      const nextCount = user.failed_attempts + 1;

      if (nextCount > MAX_FAILED_BEFORE_LOCK) {
        const unlockAt = new Date(Date.now() + LOCKOUT_HOURS * 3600 * 1000);
        await pool.query(
          `UPDATE users SET failed_attempts = $1, account_status = 'locked' WHERE user_id = $2`,
          [nextCount, user.user_id]
        );
        await pool.query(
          `INSERT INTO account_lockouts (user_id, locked_at, unlock_at, lockout_status)
           VALUES ($1, NOW(), $2, 'active')`,
          [user.user_id, unlockAt]
        );
        await pool.query(
          `INSERT INTO login_attempts (user_id, identifier, status, ip_address, failed_attempt_count, reason)
           VALUES ($1, $2, 'failed', $3, $4, 'Account locked for 24 hours after 4 failed attempts')`,
          [user.user_id, cleanId, ip, nextCount]
        );
        await logAudit(user.user_id, 'ACCOUNT_LOCKED', `Account locked for ${LOCKOUT_HOURS}h after ${nextCount} failed login attempts`, ip);

        return res.status(423).json({
          locked: true,
          error: 'Account Locked',
          unlockAt: unlockAt.toISOString(),
          remainingSeconds: LOCKOUT_HOURS * 3600,
          failedAttempts: nextCount,
        });
      }

      await pool.query(`UPDATE users SET failed_attempts = $1 WHERE user_id = $2`, [nextCount, user.user_id]);
      await pool.query(
        `INSERT INTO login_attempts (user_id, identifier, status, ip_address, failed_attempt_count, reason)
         VALUES ($1, $2, 'failed', $3, $4, 'Invalid password')`,
        [user.user_id, cleanId, ip, nextCount]
      );

      const remainingBeforeLock = MAX_FAILED_BEFORE_LOCK + 1 - nextCount;
      return res.status(401).json({
        error: `Invalid password. Attempt ${nextCount} of 4 recorded (${remainingBeforeLock} attempt${remainingBeforeLock === 1 ? '' : 's'} remaining before 24-hour lockout).`,
        failedAttempts: nextCount,
        remainingBeforeLock,
      });
    }

    // Successful login -> reset failed counter for this account only
    await pool.query(
      `UPDATE users SET failed_attempts = 0, account_status = 'active' WHERE user_id = $1`,
      [user.user_id]
    );
    await pool.query(
      `INSERT INTO login_attempts (user_id, identifier, status, ip_address, failed_attempt_count, reason)
       VALUES ($1, $2, 'success', $3, 0, 'Authenticated')`,
      [user.user_id, cleanId, ip]
    );
    await logAudit(user.user_id, 'USER_LOGIN', `${user.role_name} logged in (${user.email})`, ip);

    const token = signUserToken(user);
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 8 * 60 * 60 * 1000,
    });

    return res.json({
      message: 'Login successful',
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        srn: user.srn,
        division: user.division,
        role_name: user.role_name,
      },
      redirectTo: `/${user.role_name.toLowerCase()}`,
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Internal server error during login.' });
  }
});

router.post('/logout', async (req, res) => {
  const user = await resolveUserFromRequest(req);
  if (user) {
    await logAudit(user.user_id, 'USER_LOGOUT', `${user.role_name} logged out`, getClientIp(req));
  }
  res.clearCookie(COOKIE_NAME);
  return res.json({ message: 'Logged out successfully.' });
});

router.get('/me', async (req, res) => {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Not authenticated.' });
  }
  return res.json({ user });
});

module.exports = router;
