# Pariksha — Online Examination Management System

**Pariksha** is a full-stack web-based examination management system built with **Node.js**, **Express.js**, **PostgreSQL**, and **Bootstrap 5**.

## Features Implemented

### 1. Role-Based Access Control (RBAC)
- **Student (`/student`, `/exam/:examId`)**: Register, log in, view assigned/scheduled exams, read instructions, start exams only within the scheduled window, answer questions with live countdown timer + 5-minute warning + auto-submit, view results, attendance history, and notifications (15-min reminder, exam starting, 5-min warning, result available).
- **Faculty (`/faculty`)**: Create/edit/delete examinations and questions (MCQ, True/False, Short Answer, Coding), view registered students (read-only), inspect attendance & submitted answers, evaluate and publish results, view exam performance reports, and review malpractice/tab-switch reports.
- **Administrator (`/admin`)**: Full user management (add/remove students & faculty, change/reset passwords, manage roles, activate/deactivate/unlock accounts), login & 24-hour lockout monitoring with live remaining countdown, exam & malpractice monitoring, audit logs, and an interactive **PostgreSQL Database Viewer** across all tables.

### 2. Security & Anti-Cheating
- **Password Hashing**: `bcryptjs` (never stored in plain text).
- **Per-Account 24-Hour Lockout**: Failed attempts 1–3 are recorded in `login_attempts`; the 4th failed attempt locks **only that specific account** for 24 hours (`account_lockouts`) and shows a live updating countdown timer on the login page.
- **Tab-Switch Warning & Termination**:
  - 1st–3rd tab switch: Records event in `malpractice_events` and displays Warnings 1, 2, and 3.
  - 4th tab switch: Automatically terminates the examination (`status = 'terminated'`) and preserves available answers.
- **Camera Monitoring Hook**: The `camera_monitoring` PostgreSQL table and `exams.camera_monitoring_enabled` flag are included and wired into session initialization so live webcam malpractice checks can be added next.

## Setup & Running

1. Ensure PostgreSQL is running and `.env` is configured (`PGHOST`, `PGPORT`, `PGDATABASE=pariksha`, `PGUSER`, `PGPASSWORD`).
2. Initialize schema and seed realistic sample data (10+ interconnected records across tables):
   ```bash
   npm run seed
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Seeded Demo Accounts

| Role | Email | SRN / ID | Password | Notes |
| --- | --- | --- | --- | --- |
| Student | `aarav@pariksha.edu` | `PES1UG24CS001` | `Student@123` | Active (`CSE-A`) |
| Student | `varun@pariksha.edu` | `PES1UG24CS011` | `Student@123` | Pre-seeded 24h Lockout Demo |
| Faculty | `ananya.sharma@pariksha.edu` | `FAC001` | `Faculty@123` | Active (`CSE-A`) |
| Admin | `admin@pariksha.edu` | `ADM001` | `Admin@123` | Full System Access |
