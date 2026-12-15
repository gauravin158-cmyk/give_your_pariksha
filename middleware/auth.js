const jwt = require('jsonwebtoken');
const pool = require('../db/pool');

const COOKIE_NAME = process.env.SESSION_COOKIE_NAME || 'pariksha_token';
const JWT_SECRET = process.env.JWT_SECRET || 'pariksha_dev_secret';

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

function signUserToken(user) {
  return jwt.sign(
    {
      user_id: user.user_id,
      role: user.role_name,
      email: user.email,
    },
    JWT_SECRET,
    { expiresIn: '8h' }
  );
}

async function resolveUserFromRequest(req) {
  let token = req.cookies?.[COOKIE_NAME];
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7);
  }
  if (!token) return null;

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const res = await pool.query(
      `SELECT u.user_id, u.name, u.email, u.srn, u.division, u.account_status, r.role_name
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE u.user_id = $1`,
      [payload.user_id]
    );
    if (res.rowCount === 0) return null;
    const user = res.rows[0];
    if (user.account_status !== 'active') return null;
    return user;
  } catch {
    return null;
  }
}

async function authenticateApi(req, res, next) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  req.user = user;
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role_name)) {
      return res.status(403).json({
        error: `Forbidden: ${req.user.role_name} role cannot access this resource.`,
      });
    }
    next();
  };
}

function requirePageRole(...allowedRoles) {
  return async (req, res, next) => {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.redirect('/login');
    }
    if (!allowedRoles.includes(user.role_name)) {
      return res.status(403).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>403 Access Denied - Pariksha</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
</head>
<body class="bg-light d-flex align-items-center justify-content-center min-vh-100">
  <div class="card shadow-sm border-0 p-4 text-center" style="max-width: 480px;">
    <div class="text-danger fw-bold fs-1 mb-2">403</div>
    <h1 class="h4 fw-bold mb-2">Access Denied</h1>
    <p class="text-muted mb-3">
      Your account role (<strong>${user.role_name}</strong>) is not authorized to access <code>${req.path}</code>.
      Role-Based Access Control (RBAC) enforces strict separation between Student, Faculty, and Admin portals.
    </p>
    <a href="/${user.role_name.toLowerCase()}" class="btn btn-primary">Return to ${user.role_name} Dashboard</a>
  </div>
</body>
</html>`);
    }
    req.user = user;
    next();
  };
}

module.exports = {
  COOKIE_NAME,
  getClientIp,
  signUserToken,
  resolveUserFromRequest,
  authenticateApi,
  requireRole,
  requirePageRole,
};
