# Pariksha — Online DSA & DAA Coding Examination System

**Pariksha** is a full-stack web-based coding examination system (inspired by HackerRank) focused on **DSA (Data Structures & Algorithms)** and **DAA (Design & Analysis of Algorithms)** using **C** and **C++**, built with **Node.js**, **Express.js**, **PostgreSQL**, and **Bootstrap 5**.

## Features

### 1. HackerRank-Style Coding Assessments (C & C++)
- **2 Focused Courses**: All assessments are organized under **DSA** and **DAA**.
- **Multi-Testcase & Hidden Testcases**: Faculty can insert any number of visible sample test cases and hidden evaluation test cases per problem (`test_cases` table).
- **Iterative Retry Flow**: Students can run sample or all test cases in **C (`gcc`)** or **C++ (`g++`)**. If any test case fails, the console reports passed/failed cases (without exposing hidden inputs/outputs) and lets the student keep editing and retrying until the exam timer reaches `00:00`.
- **Automatic Local or Remote C/C++ Execution**: Automatically uses local `gcc`/`g++`/`clang` if installed, or falls back to Wandbox GCC (`https://wandbox.org/api/compile.json`) when running online.

### 2. Role-Based Access Control (RBAC) & Security
- **Student (`/student`, `/exam/:examId`)**: Live assessment spotlight, DSA/DAA filtering, split-pane C/C++ coding IDE, countdown timer with 5-minute warning & auto-submit, tab-switch monitoring (Warnings 1–3, 4th switch terminates exam), results, attendance history, and notifications.
- **Faculty (`/faculty`)**: Create/edit/delete DSA & DAA assessments, dynamic multi-testcase coding problem builder, inspect student C/C++ code and test case scores, evaluate & publish results, and view malpractice reports.
- **Administrator (`/admin`)**: Full user/role/password management, 24-hour per-account lockout monitoring (locks after 4 failed login attempts with live countdown), audit logs, and a 17-table **PostgreSQL Database Viewer**.

## Setup & Running

1. Ensure PostgreSQL is running and `.env` is configured.
2. Initialize schema and seed DSA & DAA assessments:
   ```bash
   npm run seed
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open [http://localhost:3000](http://localhost:3000).
