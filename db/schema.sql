-- Pariksha Examination Management System - PostgreSQL Relational Schema

CREATE TABLE IF NOT EXISTS roles (
  role_id SERIAL PRIMARY KEY,
  role_name VARCHAR(30) UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS users (
  user_id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  srn VARCHAR(40) UNIQUE,
  division VARCHAR(40) NOT NULL DEFAULT 'CSE-A',
  password VARCHAR(255) NOT NULL,
  role_id INTEGER NOT NULL REFERENCES roles(role_id) ON DELETE RESTRICT,
  account_status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'inactive', 'locked')),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS login_attempts (
  attempt_id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  identifier VARCHAR(160) NOT NULL,
  attempt_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status VARCHAR(30) NOT NULL CHECK (status IN ('success', 'failed', 'locked_blocked')),
  ip_address VARCHAR(64),
  failed_attempt_count INTEGER NOT NULL DEFAULT 0,
  reason VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS account_lockouts (
  lockout_id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unlock_at TIMESTAMPTZ NOT NULL,
  lockout_status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (lockout_status IN ('active', 'expired', 'unlocked_by_admin')),
  unlocked_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS exams (
  exam_id SERIAL PRIMARY KEY,
  exam_name VARCHAR(200) NOT NULL,
  subject VARCHAR(120) NOT NULL,
  instructions TEXT NOT NULL DEFAULT 'Solve each problem in C or C++. You can run and retry test cases until the exam timer expires.',
  exam_date DATE NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  duration INTEGER NOT NULL CHECK (duration > 0 AND duration <= 180),
  maximum_marks INTEGER NOT NULL CHECK (maximum_marks > 0 AND maximum_marks <= 100),
  assigned_division VARCHAR(60) NOT NULL DEFAULT 'ALL',
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('draft', 'scheduled', 'active', 'completed', 'cancelled')),
  copy_paste_restricted BOOLEAN NOT NULL DEFAULT TRUE,
  camera_monitoring_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exam_assignments (
  exam_id INTEGER NOT NULL REFERENCES exams(exam_id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  PRIMARY KEY (exam_id, student_id)
);

CREATE TABLE IF NOT EXISTS questions (
  question_id SERIAL PRIMARY KEY,
  title VARCHAR(200),
  question_text TEXT NOT NULL,
  marks INTEGER NOT NULL CHECK (marks > 0 AND marks <= 100),
  question_type VARCHAR(30) NOT NULL DEFAULT 'coding' CHECK (question_type IN ('mcq', 'true_false', 'short_answer', 'coding')),
  difficulty VARCHAR(20) NOT NULL DEFAULT 'Medium' CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
  constraints TEXT,
  starter_code_c TEXT,
  starter_code_cpp TEXT,
  options JSONB,
  correct_answer TEXT,
  subject VARCHAR(120),
  created_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS test_cases (
  testcase_id SERIAL PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES questions(question_id) ON DELETE CASCADE,
  input_data TEXT NOT NULL DEFAULT '',
  expected_output TEXT NOT NULL DEFAULT '',
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  tc_order INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS exam_questions (
  exam_id INTEGER NOT NULL REFERENCES exams(exam_id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(question_id) ON DELETE CASCADE,
  question_order INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (exam_id, question_id)
);

CREATE TABLE IF NOT EXISTS exam_sessions (
  session_id SERIAL PRIMARY KEY,
  exam_id INTEGER NOT NULL REFERENCES exams(exam_id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  end_time TIMESTAMPTZ,
  status VARCHAR(30) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'auto_submitted', 'terminated', 'evaluated')),
  tab_switch_count INTEGER NOT NULL DEFAULT 0,
  warning_count INTEGER NOT NULL DEFAULT 0,
  UNIQUE (exam_id, student_id)
);

CREATE TABLE IF NOT EXISTS answers (
  answer_id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES exam_sessions(session_id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(question_id) ON DELETE CASCADE,
  answer TEXT,
  language VARCHAR(16) DEFAULT 'cpp',
  testcases_passed INTEGER NOT NULL DEFAULT 0,
  total_testcases INTEGER NOT NULL DEFAULT 0,
  last_run_summary JSONB,
  marks_awarded NUMERIC(6,2) DEFAULT NULL,
  is_correct BOOLEAN DEFAULT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, question_id)
);

CREATE TABLE IF NOT EXISTS attendance (
  attendance_id SERIAL PRIMARY KEY,
  exam_id INTEGER NOT NULL REFERENCES exams(exam_id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'Present' CHECK (status IN ('Present', 'Absent')),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (exam_id, student_id)
);

CREATE TABLE IF NOT EXISTS malpractice_events (
  event_id SERIAL PRIMARY KEY,
  session_id INTEGER REFERENCES exam_sessions(session_id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  exam_id INTEGER NOT NULL REFERENCES exams(exam_id) ON DELETE CASCADE,
  event_type VARCHAR(60) NOT NULL,
  warning_number INTEGER NOT NULL DEFAULT 1,
  event_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  action_taken VARCHAR(80) NOT NULL,
  details TEXT
);

CREATE TABLE IF NOT EXISTS camera_monitoring (
  monitoring_id SERIAL PRIMARY KEY,
  session_id INTEGER REFERENCES exam_sessions(session_id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  exam_id INTEGER NOT NULL REFERENCES exams(exam_id) ON DELETE CASCADE,
  camera_status VARCHAR(40) NOT NULL DEFAULT 'disabled' CHECK (camera_status IN ('disabled', 'active', 'permission_denied', 'violation_detected', 'stopped')),
  alert_type VARCHAR(80),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  notification_id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  exam_id INTEGER REFERENCES exams(exam_id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  notification_type VARCHAR(40) NOT NULL CHECK (notification_type IN ('upcoming_exam', 'reminder_15m', 'exam_starting', 'warning_5m', 'result_available', 'security_alert', 'general')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_status BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS results (
  result_id SERIAL PRIMARY KEY,
  exam_id INTEGER NOT NULL REFERENCES exams(exam_id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  marks NUMERIC(7,2) NOT NULL DEFAULT 0 CHECK (marks >= 0 AND marks <= 100),
  maximum_marks INTEGER NOT NULL,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  questions_passed INTEGER NOT NULL DEFAULT 0,
  total_questions INTEGER NOT NULL DEFAULT 0,
  result_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (result_status IN ('pending', 'published', 'pass', 'fail', 'terminated')),
  evaluated_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  evaluated_at TIMESTAMPTZ,
  UNIQUE (exam_id, student_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  log_id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  action VARCHAR(120) NOT NULL,
  details TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_user ON login_attempts(user_id, attempt_time DESC);
CREATE INDEX IF NOT EXISTS idx_account_lockouts_user ON account_lockouts(user_id, lockout_status);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_exam_student ON exam_sessions(exam_id, student_id);
CREATE INDEX IF NOT EXISTS idx_malpractice_exam_student ON malpractice_events(exam_id, student_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_test_cases_question ON test_cases(question_id, tc_order);
