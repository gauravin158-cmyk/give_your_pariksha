require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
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

app.get('/exam/:examId', requirePageRole('Student'), (req, res) => {
  return res.sendFile(path.join(__dirname, 'views', 'exam.html'));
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
