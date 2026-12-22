require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const pool = require('./db/pool');
const { requirePageRole, resolveUserFromRequest } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');
const facultyRoutes = require('./routes/faculty');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Public static assets (CSS, client JS, images) — no HTML portals inside public/
app.use('/assets', express.static(path.join(__dirname, 'public')));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/faculty', facultyRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'Pariksha Examination System', timestamp: new Date().toISOString() });
});

// Page Routes with Strict Role-Based Access Control
app.get('/', async (req, res) => {
  const user = await resolveUserFromRequest(req);
  if (user) {
    return res.redirect(`/${user.role_name.toLowerCase()}`);
  }
  return res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/login', async (req, res) => {
  const user = await resolveUserFromRequest(req);
  if (user) {
    return res.redirect(`/${user.role_name.toLowerCase()}`);
  }
  return res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/register', (req, res) => {
  return res.sendFile(path.join(__dirname, 'views', 'register.html'));
});

app.get('/student', requirePageRole('Student'), (req, res) => {
  return res.sendFile(path.join(__dirname, 'views', 'student.html'));
});

app.get('/exam/:examId', requirePageRole('Student'), async (req, res) => {
  try {
    const examRes = await pool.query(`SELECT * FROM exams WHERE exam_id = $1`, [req.params.examId]);
    if (examRes.rowCount === 0) {
      return res.status(404).redirect('/student');
    }
    const exam = examRes.rows[0];
    const now = Date.now();
    const startMs = new Date(exam.start_time).getTime();
    const endMs = new Date(exam.end_time).getTime();
    const isStarted = exam.status === 'active' && now >= startMs && now <= endMs;

    if (!isStarted) {
      return res.status(403).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Exam Access Blocked - Pariksha</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link href="/assets/css/pariksha.css" rel="stylesheet">
</head>
<body class="d-flex align-items-center justify-content-center min-vh-100">
  <div class="card card-panel p-4 text-center" style="max-width: 500px;">
    <div class="text-danger fw-bold fs-2 mb-2">Access Blocked</div>
    <h1 class="h5 fw-bold mb-2">Examination Not Started Yet</h1>
    <p class="text-muted small mb-3">
      Access to <strong>${exam.exam_name.replace(/</g, '&lt;')}</strong> is blocked until the examination is started (status: <code>${exam.status}</code>).
    </p>
    <a href="/student" class="btn btn-primary fw-semibold">Return to Student Dashboard</a>
  </div>
</body>
</html>`);
    }
    return res.sendFile(path.join(__dirname, 'views', 'exam.html'));
  } catch {
    return res.status(500).redirect('/student');
  }
});

app.get('/faculty', requirePageRole('Faculty'), (req, res) => {
  return res.sendFile(path.join(__dirname, 'views', 'faculty.html'));
});

app.get('/admin', requirePageRole('Admin'), (req, res) => {
  return res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  return res.status(404).redirect('/login');
});

app.listen(PORT, () => {
  console.log(`Pariksha Examination System running at http://localhost:${PORT}`);
});
