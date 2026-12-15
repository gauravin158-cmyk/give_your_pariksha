require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./pool');
const { initDb } = require('./init');

async function seed() {
  await initDb();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Reset tables in dependency order for clean repeatable seeding
    await client.query(`
      TRUNCATE TABLE
        audit_logs,
        camera_monitoring,
        notifications,
        results,
        malpractice_events,
        attendance,
        answers,
        exam_sessions,
        exam_questions,
        questions,
        exam_assignments,
        exams,
        account_lockouts,
        login_attempts,
        users,
        roles
      RESTART IDENTITY CASCADE;
    `);

    // 1. Roles
    const roleRes = await client.query(`
      INSERT INTO roles (role_name, description) VALUES
      ('Student', 'Can register, attend scheduled exams, view results, attendance, and notifications'),
      ('Faculty', 'Can create/manage exams and questions, monitor sessions, evaluate and publish results'),
      ('Admin', 'Full control over users, passwords, roles, security logs, lockouts, and database records')
      RETURNING role_id, role_name;
    `);
    const roleMap = {};
    for (const r of roleRes.rows) roleMap[r.role_name] = r.role_id;

    // Hash demo passwords
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const facultyHash = await bcrypt.hash('Faculty@123', 10);
    const studentHash = await bcrypt.hash('Student@123', 10);

    // 2. Users (1 Admin, 3 Faculty, 11 Students = 15 users)
    const usersData = [
      ['Dr. Rajesh Nair', 'admin@pariksha.edu', 'ADM001', 'ADMIN', adminHash, roleMap.Admin, 'active', 0],
      ['Prof. Ananya Sharma', 'ananya.sharma@pariksha.edu', 'FAC001', 'CSE-A', facultyHash, roleMap.Faculty, 'active', 0],
      ['Prof. Vikram Deshmukh', 'vikram.d@pariksha.edu', 'FAC002', 'CSE-B', facultyHash, roleMap.Faculty, 'active', 0],
      ['Prof. Meera Iyer', 'meera.iyer@pariksha.edu', 'FAC003', 'ECE-A', facultyHash, roleMap.Faculty, 'active', 0],
      ['Aarav Kulkarni', 'aarav@pariksha.edu', 'PES1UG24CS001', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Diya Patel', 'diya@pariksha.edu', 'PES1UG24CS002', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Rohan Verma', 'rohan@pariksha.edu', 'PES1UG24CS003', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Sneha Reddy', 'sneha@pariksha.edu', 'PES1UG24CS004', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Karthik Rao', 'karthik@pariksha.edu', 'PES1UG24CS005', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Priya Menon', 'priya@pariksha.edu', 'PES1UG24CS006', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Aditya Joshi', 'aditya@pariksha.edu', 'PES1UG24CS007', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Neha Gupta', 'neha@pariksha.edu', 'PES1UG24CS008', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Siddharth Malhotra', 'siddharth@pariksha.edu', 'PES1UG24CS009', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Tanvi Deshpande', 'tanvi@pariksha.edu', 'PES1UG24EC010', 'ECE-A', studentHash, roleMap.Student, 'active', 0],
      ['Varun Hegde', 'varun@pariksha.edu', 'PES1UG24CS011', 'CSE-A', studentHash, roleMap.Student, 'locked', 4],
    ];

    const userIds = {};
    for (const u of usersData) {
      const res = await client.query(
        `INSERT INTO users (name, email, srn, division, password, role_id, account_status, failed_attempts)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING user_id, email`,
        u
      );
      userIds[res.rows[0].email] = res.rows[0].user_id;
    }

    const adminId = userIds['admin@pariksha.edu'];
    const fac1 = userIds['ananya.sharma@pariksha.edu'];
    const fac2 = userIds['vikram.d@pariksha.edu'];
    const fac3 = userIds['meera.iyer@pariksha.edu'];

    const students = [
      userIds['aarav@pariksha.edu'],
      userIds['diya@pariksha.edu'],
      userIds['rohan@pariksha.edu'],
      userIds['sneha@pariksha.edu'],
      userIds['karthik@pariksha.edu'],
      userIds['priya@pariksha.edu'],
      userIds['aditya@pariksha.edu'],
      userIds['neha@pariksha.edu'],
      userIds['siddharth@pariksha.edu'],
      userIds['tanvi@pariksha.edu'],
      userIds['varun@pariksha.edu'],
    ];

    // 3. Account Lockouts (2 records: 1 active 24h lockout for Varun, 1 past unlocked for Rohan)
    await client.query(`
      INSERT INTO account_lockouts (user_id, locked_at, unlock_at, lockout_status, unlocked_by) VALUES
      ($1, NOW() - INTERVAL '25 minutes', NOW() + INTERVAL '23 hours 35 minutes', 'active', NULL),
      ($2, NOW() - INTERVAL '5 days', NOW() - INTERVAL '4 days', 'unlocked_by_admin', $3);
    `, [userIds['varun@pariksha.edu'], userIds['rohan@pariksha.edu'], adminId]);

    // 4. Login Attempts (14 records)
    await client.query(`
      INSERT INTO login_attempts (user_id, identifier, attempt_time, status, ip_address, failed_attempt_count, reason) VALUES
      ($1, 'admin@pariksha.edu', NOW() - INTERVAL '3 hours', 'success', '127.0.0.1', 0, 'Authenticated'),
      ($2, 'ananya.sharma@pariksha.edu', NOW() - INTERVAL '2 hours', 'success', '192.168.1.14', 0, 'Authenticated'),
      ($3, 'vikram.d@pariksha.edu', NOW() - INTERVAL '90 minutes', 'success', '192.168.1.18', 0, 'Authenticated'),
      ($4, 'aarav@pariksha.edu', NOW() - INTERVAL '1 hour', 'success', '192.168.1.25', 0, 'Authenticated'),
      ($5, 'diya@pariksha.edu', NOW() - INTERVAL '55 minutes', 'success', '192.168.1.26', 0, 'Authenticated'),
      ($6, 'rohan@pariksha.edu', NOW() - INTERVAL '5 days', 'failed', '192.168.1.30', 1, 'Invalid password'),
      ($6, 'rohan@pariksha.edu', NOW() - INTERVAL '45 minutes', 'success', '192.168.1.30', 0, 'Authenticated'),
      ($7, 'sneha@pariksha.edu', NOW() - INTERVAL '40 minutes', 'success', '192.168.1.31', 0, 'Authenticated'),
      ($8, 'priya@pariksha.edu', NOW() - INTERVAL '35 minutes', 'success', '192.168.1.35', 0, 'Authenticated'),
      ($9, 'varun@pariksha.edu', NOW() - INTERVAL '28 minutes', 'failed', '192.168.1.44', 1, 'Invalid password'),
      ($9, 'varun@pariksha.edu', NOW() - INTERVAL '27 minutes', 'failed', '192.168.1.44', 2, 'Invalid password'),
      ($9, 'varun@pariksha.edu', NOW() - INTERVAL '26 minutes', 'failed', '192.168.1.44', 3, 'Invalid password'),
      ($9, 'varun@pariksha.edu', NOW() - INTERVAL '25 minutes', 'failed', '192.168.1.44', 4, 'Account locked for 24 hours after 4 failed attempts'),
      ($9, 'varun@pariksha.edu', NOW() - INTERVAL '10 minutes', 'locked_blocked', '192.168.1.44', 4, 'Login blocked while account is locked');
    `, [
      adminId, fac1, fac2,
      userIds['aarav@pariksha.edu'], userIds['diya@pariksha.edu'],
      userIds['rohan@pariksha.edu'], userIds['sneha@pariksha.edu'],
      userIds['priya@pariksha.edu'], userIds['varun@pariksha.edu']
    ]);

    // 5. Exams (10 realistic exams: 2 live right now, 3 upcoming, 5 completed)
    const examsData = [
      // Live Now
      ['Data Structures & Algorithms - Live Assessment', 'Data Structures (CS201)', 'Answer all 5 questions within 45 minutes. Tab switching is strictly monitored.', 0, -1, 4, 45, 25, 'ALL', 'active', true, false, fac1],
      ['Database Management Systems - Live Quiz', 'DBMS (CS204)', 'Covers SQL normalization, transactions, and indexing. 30 minutes duration.', 0, -1, 5, 30, 15, 'ALL', 'active', true, false, fac1],
      // Upcoming (including 1 starting in 12 mins for 15-min reminder demo!)
      ['Operating Systems - Unit Test 2', 'Operating Systems (CS301)', 'Covers process scheduling, deadlocks, and virtual memory.', 0, 0.2, 2.2, 40, 20, 'CSE-A', 'scheduled', true, false, fac1],
      ['Computer Networks - Midterm', 'Computer Networks (CS302)', 'TCP/IP, routing algorithms, and congestion control.', 1, 24, 26, 60, 40, 'ALL', 'scheduled', true, false, fac2],
      ['Software Engineering - Design Patterns', 'Software Engineering (CS305)', 'UML diagrams, SOLID principles, and architecture.', 2, 48, 50, 45, 30, 'CSE-B', 'scheduled', true, false, fac2],
      // Completed
      ['C Programming Fundamentals', 'Programming in C (CS101)', 'Pointers, arrays, structures, and memory allocation.', -10, -240, -238, 45, 20, 'ALL', 'completed', true, false, fac1],
      ['Object Oriented Programming in Java', 'OOP Java (CS202)', 'Inheritance, polymorphism, interfaces, and exception handling.', -7, -168, -166, 45, 20, 'ALL', 'completed', true, false, fac1],
      ['Discrete Mathematics - Quiz 1', 'Discrete Math (MA201)', 'Graph theory, combinatorics, and recurrence relations.', -5, -120, -118, 30, 15, 'CSE-A', 'completed', true, false, fac2],
      ['Digital Logic Design - Assessment', 'Digital Logic (EC201)', 'Boolean algebra, Karnaugh maps, flip-flops, and counters.', -3, -72, -70, 40, 20, 'ALL', 'completed', true, false, fac3],
      ['Web Technologies - Lab Evaluation', 'Web Tech (CS208)', 'HTML5, CSS3, REST APIs, and asynchronous JavaScript.', -1, -26, -24, 45, 25, 'ALL', 'completed', true, false, fac2],
    ];

    const examIds = [];
    for (const ex of examsData) {
      const [name, subj, instr, dayOffset, startHours, endHours, dur, maxMarks, div, status, cpr, cam, creator] = ex;
      const res = await client.query(`
        INSERT INTO exams (
          exam_name, subject, instructions, exam_date, start_time, end_time,
          duration, maximum_marks, assigned_division, status,
          copy_paste_restricted, camera_monitoring_enabled, created_by
        ) VALUES (
          $1, $2, $3,
          (CURRENT_DATE + ($4 || ' days')::INTERVAL)::DATE,
          NOW() + ($5 || ' hours')::INTERVAL,
          NOW() + ($6 || ' hours')::INTERVAL,
          $7, $8, $9, $10, $11, $12, $13
        ) RETURNING exam_id;
      `, [name, subj, instr, dayOffset, startHours, endHours, dur, maxMarks, div, status, cpr, cam, creator]);
      examIds.push(res.rows[0].exam_id);
    }

    // 6. Questions (20 questions across subjects)
    const questionsData = [
      // DSA (Q1-Q5 -> 25 marks)
      ['What is the worst-case time complexity of searching an element in a balanced Binary Search Tree (AVL Tree)?', 5, 'mcq', JSON.stringify(['O(1)', 'O(log n)', 'O(n)', 'O(n log n)']), 'O(log n)', 'Data Structures (CS201)', fac1],
      ['Which data structure uses LIFO (Last In, First Out) ordering?', 5, 'mcq', JSON.stringify(['Queue', 'Stack', 'Min Heap', 'Adjacency List']), 'Stack', 'Data Structures (CS201)', fac1],
      ['A Breadth-First Search (BFS) traversal of a graph always uses a Queue.', 5, 'true_false', JSON.stringify(['True', 'False']), 'True', 'Data Structures (CS201)', fac1],
      ['Which sorting algorithm has O(n log n) time complexity in the worst case and is NOT in-place by default?', 5, 'mcq', JSON.stringify(['Quick Sort', 'Insertion Sort', 'Merge Sort', 'Bubble Sort']), 'Merge Sort', 'Data Structures (CS201)', fac1],
      ['Briefly explain why hashing provides O(1) average lookup time and mention one collision resolution technique.', 5, 'short_answer', null, 'Hash function maps keys to array indices; collision techniques include chaining or open addressing.', 'Data Structures (CS201)', fac1],

      // DBMS (Q6-Q8 -> 15 marks)
      ['Which normal form eliminates transitive functional dependencies?', 5, 'mcq', JSON.stringify(['1NF', '2NF', '3NF', 'Unnormalized']), '3NF', 'DBMS (CS204)', fac1],
      ['In ACID properties, what does the letter "I" stand for?', 5, 'mcq', JSON.stringify(['Integrity', 'Isolation', 'Indexing', 'Immutability']), 'Isolation', 'DBMS (CS204)', fac1],
      ['A primary key column in PostgreSQL can contain NULL values.', 5, 'true_false', JSON.stringify(['True', 'False']), 'False', 'DBMS (CS204)', fac1],

      // OS (Q9-Q12 -> 20 marks)
      ['Which CPU scheduling algorithm can suffer from the convoy effect?', 5, 'mcq', JSON.stringify(['Round Robin', 'FCFS', 'SRTF', 'Multilevel Feedback Queue']), 'FCFS', 'Operating Systems (CS301)', fac1],
      ['Name the four Coffman conditions required for a deadlock to occur.', 5, 'short_answer', null, 'Mutual exclusion, Hold and wait, No preemption, Circular wait.', 'Operating Systems (CS301)', fac1],
      ['Thrashing occurs when a system spends more time paging than executing instructions.', 5, 'true_false', JSON.stringify(['True', 'False']), 'True', 'Operating Systems (CS301)', fac1],
      ['Which page replacement algorithm suffers from Belady’s Anomaly?', 5, 'mcq', JSON.stringify(['LRU', 'Optimal', 'FIFO', 'LFU']), 'FIFO', 'Operating Systems (CS301)', fac1],

      // Networks & SE (Q13-Q15)
      ['Which OSI layer is responsible for logical addressing and routing?', 10, 'mcq', JSON.stringify(['Data Link Layer', 'Network Layer', 'Transport Layer', 'Session Layer']), 'Network Layer', 'Computer Networks (CS302)', fac2],
      ['HTTPS uses TLS/SSL on top of HTTP to encrypt communication.', 10, 'true_false', JSON.stringify(['True', 'False']), 'True', 'Computer Networks (CS302)', fac2],
      ['Explain the Single Responsibility Principle (SRP) in SOLID design.', 10, 'short_answer', null, 'A class should have only one reason to change, meaning one focused responsibility.', 'Software Engineering (CS305)', fac2],

      // Completed exam questions (Q16-Q20)
      ['Which operator in C returns the memory address of a variable?', 5, 'mcq', JSON.stringify(['*', '&', '->', 'sizeof']), '&', 'Programming in C (CS101)', fac1],
      ['In Java, which keyword prevents a method from being overridden in a subclass?', 5, 'mcq', JSON.stringify(['static', 'abstract', 'final', 'private']), 'final', 'OOP Java (CS202)', fac1],
      ['A connected acyclic graph with n vertices has exactly n - 1 edges.', 5, 'true_false', JSON.stringify(['True', 'False']), 'True', 'Discrete Math (MA201)', fac2],
      ['A JK flip-flop eliminates the invalid state present in an SR flip-flop.', 5, 'true_false', JSON.stringify(['True', 'False']), 'True', 'Digital Logic (EC201)', fac3],
      ['Which HTTP status code represents "Unauthorized" (authentication required)?', 5, 'mcq', JSON.stringify(['200', '401', '403', '404']), '401', 'Web Tech (CS208)', fac2],
    ];

    const qIds = [];
    for (const q of questionsData) {
      const res = await client.query(
        `INSERT INTO questions (question_text, marks, question_type, options, correct_answer, subject, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING question_id`,
        q
      );
      qIds.push(res.rows[0].question_id);
    }

    // Link questions to exams
    const examQLinks = [
      [examIds[0], qIds[0], 1], [examIds[0], qIds[1], 2], [examIds[0], qIds[2], 3], [examIds[0], qIds[3], 4], [examIds[0], qIds[4], 5],
      [examIds[1], qIds[5], 1], [examIds[1], qIds[6], 2], [examIds[1], qIds[7], 3],
      [examIds[2], qIds[8], 1], [examIds[2], qIds[9], 2], [examIds[2], qIds[10], 3], [examIds[2], qIds[11], 4],
      [examIds[3], qIds[12], 1], [examIds[3], qIds[13], 2],
      [examIds[4], qIds[14], 1],
      [examIds[5], qIds[15], 1], [examIds[5], qIds[0], 2],
      [examIds[6], qIds[16], 1], [examIds[6], qIds[1], 2],
      [examIds[7], qIds[17], 1], [examIds[7], qIds[2], 2],
      [examIds[8], qIds[18], 1], [examIds[8], qIds[3], 2],
      [examIds[9], qIds[19], 1], [examIds[9], qIds[7], 2],
    ];
    for (const link of examQLinks) {
      await client.query(
        `INSERT INTO exam_questions (exam_id, question_id, question_order) VALUES ($1, $2, $3)`,
        link
      );
    }

    // 7. Exam Sessions, Answers, Attendance, Results (12+ sessions across completed exams + 1 live session for Diya)
    const completedSessions = [
      // Exam 5 (C Prog, max 20)
      { examIdx: 5, student: students[0], status: 'evaluated', tabs: 0, warns: 0, marks: 18, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 14400 },
      { examIdx: 5, student: students[1], status: 'evaluated', tabs: 1, warns: 1, marks: 16, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 14400 },
      { examIdx: 5, student: students[2], status: 'terminated', tabs: 4, warns: 3, marks: 0, max: 20, qPass: 0, qTot: 2, rStatus: 'terminated', minsAgo: 14400 },
      // Exam 6 (OOP Java, max 20)
      { examIdx: 6, student: students[0], status: 'evaluated', tabs: 0, warns: 0, marks: 20, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 10080 },
      { examIdx: 6, student: students[3], status: 'evaluated', tabs: 2, warns: 2, marks: 14, max: 20, qPass: 1, qTot: 2, rStatus: 'pass', minsAgo: 10080 },
      { examIdx: 6, student: students[4], status: 'evaluated', tabs: 0, warns: 0, marks: 7, max: 20, qPass: 0, qTot: 2, rStatus: 'fail', minsAgo: 10080 },
      // Exam 7 (Discrete Math, max 15)
      { examIdx: 7, student: students[0], status: 'evaluated', tabs: 0, warns: 0, marks: 15, max: 15, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 7200 },
      { examIdx: 7, student: students[1], status: 'evaluated', tabs: 0, warns: 0, marks: 12, max: 15, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 7200 },
      // Exam 8 (Digital Logic, max 20)
      { examIdx: 8, student: students[5], status: 'evaluated', tabs: 1, warns: 1, marks: 17, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 4320 },
      { examIdx: 8, student: students[9], status: 'evaluated', tabs: 0, warns: 0, marks: 19, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 4320 },
      // Exam 9 (Web Tech, max 25)
      { examIdx: 9, student: students[0], status: 'evaluated', tabs: 1, warns: 1, marks: 22, max: 25, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 1500 },
      { examIdx: 9, student: students[6], status: 'submitted', tabs: 3, warns: 3, marks: 15, max: 25, qPass: 1, qTot: 2, rStatus: 'pending', minsAgo: 1500 },
      { examIdx: 9, student: students[7], status: 'terminated', tabs: 4, warns: 3, marks: 5, max: 25, qPass: 0, qTot: 2, rStatus: 'terminated', minsAgo: 1500 },
    ];

    const sessionIds = [];
    for (const s of completedSessions) {
      const eId = examIds[s.examIdx];
      const sessRes = await client.query(`
        INSERT INTO exam_sessions (exam_id, student_id, start_time, end_time, status, tab_switch_count, warning_count)
        VALUES ($1, $2, NOW() - ($3::int * INTERVAL '1 minute'), NOW() - ($4::int * INTERVAL '1 minute'), $5, $6, $7)
        RETURNING session_id;
      `, [eId, s.student, s.minsAgo, s.minsAgo - 35, s.status, s.tabs, s.warns]);
      const sessId = sessRes.rows[0].session_id;
      sessionIds.push({ sessId, eId, student: s.student });

      await client.query(`
        INSERT INTO attendance (exam_id, student_id, status, marked_at)
        VALUES ($1, $2, 'Present', NOW() - ($3::int * INTERVAL '1 minute'));
      `, [eId, s.student, s.minsAgo]);

      const pct = Number(((s.marks / s.max) * 100).toFixed(2));
      await client.query(`
        INSERT INTO results (exam_id, student_id, marks, maximum_marks, percentage, questions_passed, total_questions, result_status, evaluated_by, evaluated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);
      `, [eId, s.student, s.marks, s.max, pct, s.qPass, s.qTot, s.rStatus, fac1, s.rStatus === 'pending' ? null : new Date(Date.now() - (s.minsAgo - 60) * 60000)]);
    }

    // Seed answers for those sessions
    const examQRes = await client.query(`SELECT eq.exam_id, eq.question_id, q.correct_answer, q.marks FROM exam_questions eq JOIN questions q ON q.question_id = eq.question_id`);
    const qByExam = {};
    for (const row of examQRes.rows) {
      if (!qByExam[row.exam_id]) qByExam[row.exam_id] = [];
      qByExam[row.exam_id].push(row);
    }
    for (const s of sessionIds) {
      const qs = qByExam[s.eId] || [];
      for (const q of qs) {
        await client.query(`
          INSERT INTO answers (session_id, question_id, answer, marks_awarded, is_correct, submitted_at)
          VALUES ($1, $2, $3, $4, true, NOW() - INTERVAL '1 day');
        `, [s.sessId, q.question_id, q.correct_answer, q.marks]);
      }
    }

    // 8. Malpractice Events (11 records demonstrating warnings 1-3 and 4th termination)
    const malEvents = [
      [sessionIds[1].sessId, students[1], examIds[5], 'tab_switch', 1, 'warning_issued', 'Switched browser tab during C Programming exam'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 1, 'warning_issued', 'Warning 1: Switched away from exam window'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 2, 'warning_issued', 'Warning 2: Second tab switch detected'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 3, 'final_warning_issued', 'Warning 3: Final warning issued'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 4, 'exam_terminated', '4th tab switch - examination automatically terminated'],
      [sessionIds[4].sessId, students[3], examIds[6], 'tab_switch', 1, 'warning_issued', 'Brief window blur detected'],
      [sessionIds[4].sessId, students[3], examIds[6], 'tab_switch', 2, 'warning_issued', 'Second tab switch detected'],
      [sessionIds[8].sessId, students[5], examIds[8], 'copy_paste_attempt', 1, 'blocked_and_logged', 'Attempted Ctrl+C on question text'],
      [sessionIds[10].sessId, students[0], examIds[9], 'tab_switch', 1, 'warning_issued', 'Accidental notification click caused tab blur'],
      [sessionIds[12].sessId, students[7], examIds[9], 'tab_switch', 3, 'final_warning_issued', 'Warning 3 issued for leaving exam tab'],
      [sessionIds[12].sessId, students[7], examIds[9], 'tab_switch', 4, 'exam_terminated', '4th violation - examination terminated automatically'],
    ];
    for (const m of malEvents) {
      await client.query(`
        INSERT INTO malpractice_events (session_id, student_id, exam_id, event_type, warning_number, action_taken, details)
        VALUES ($1, $2, $3, $4, $5, $6, $7);
      `, m);
    }

    // 9. Camera Monitoring records (10 baseline records ready for future live camera checks)
    for (let i = 0; i < 10; i++) {
      const s = sessionIds[i];
      await client.query(`
        INSERT INTO camera_monitoring (session_id, student_id, exam_id, camera_status, alert_type, notes)
        VALUES ($1, $2, $3, 'disabled', 'none', 'Camera proctoring disabled for this exam (schema hook ready)');
      `, [s.sessId, s.student, s.eId]);
    }

    // 10. Notifications (12 records)
    const notifList = [
      [students[0], examIds[0], 'Data Structures & Algorithms - Live Assessment is now active! You can start the exam.', 'exam_starting', false],
      [students[0], examIds[1], 'Database Management Systems - Live Quiz is open for submission.', 'upcoming_exam', false],
      [students[0], examIds[2], '15-Minute Reminder: Operating Systems - Unit Test 2 starts shortly.', 'reminder_15m', false],
      [students[0], examIds[9], 'Result Published: Web Technologies - Lab Evaluation results are now available.', 'result_available', true],
      [students[1], examIds[0], 'Data Structures & Algorithms - Live Assessment is live now.', 'exam_starting', false],
      [students[1], examIds[2], '15-Minute Reminder: Operating Systems - Unit Test 2 begins in ~12 minutes.', 'reminder_15m', false],
      [students[2], examIds[5], 'Security Alert: C Programming Fundamentals was terminated due to 4 tab switches.', 'security_alert', false],
      [students[3], examIds[3], 'Upcoming Exam: Computer Networks - Midterm scheduled for tomorrow.', 'upcoming_exam', false],
      [students[4], examIds[6], 'Result Published: Object Oriented Programming in Java result is ready.', 'result_available', false],
      [students[5], examIds[4], 'Upcoming Exam: Software Engineering - Design Patterns assigned to CSE-B.', 'upcoming_exam', false],
      [students[6], examIds[0], 'Data Structures & Algorithms - Live Assessment is live now.', 'exam_starting', false],
      [students[7], examIds[9], 'Security Alert: Web Technologies exam was auto-terminated on 4th violation.', 'security_alert', false],
    ];
    for (const n of notifList) {
      await client.query(`
        INSERT INTO notifications (user_id, exam_id, message, notification_type, read_status)
        VALUES ($1, $2, $3, $4, $5);
      `, n);
    }

    // 11. Audit Logs (12 records)
    const audits = [
      [adminId, 'SYSTEM_INITIALIZED', 'Seeded Pariksha database with roles, users, exams, and security records', '127.0.0.1'],
      [adminId, 'USER_CREATED', 'Created faculty account Prof. Ananya Sharma (FAC001)', '127.0.0.1'],
      [adminId, 'USER_CREATED', 'Created faculty account Prof. Vikram Deshmukh (FAC002)', '127.0.0.1'],
      [adminId, 'ACCOUNT_UNLOCKED', 'Admin unlocked student account Rohan Verma (PES1UG24CS003)', '127.0.0.1'],
      [fac1, 'EXAM_CREATED', 'Created exam: Data Structures & Algorithms - Live Assessment', '192.168.1.14'],
      [fac1, 'EXAM_CREATED', 'Created exam: Database Management Systems - Live Quiz', '192.168.1.14'],
      [fac1, 'RESULTS_PUBLISHED', 'Published results for OOP Java (CS202)', '192.168.1.14'],
      [fac2, 'EXAM_SCHEDULED', 'Scheduled Computer Networks - Midterm for ALL divisions', '192.168.1.18'],
      [fac3, 'EXAM_EVALUATED', 'Evaluated Digital Logic Design - Assessment submissions', '192.168.1.22'],
      [userIds['varun@pariksha.edu'], 'ACCOUNT_LOCKED', 'Account locked for 24h after 4 consecutive failed login attempts', '192.168.1.44'],
      [userIds['rohan@pariksha.edu'], 'EXAM_TERMINATED', 'Exam CS101 auto-terminated due to 4th tab switch violation', '192.168.1.30'],
      [userIds['neha@pariksha.edu'], 'EXAM_TERMINATED', 'Exam CS208 auto-terminated due to 4th tab switch violation', '192.168.1.38'],
    ];
    for (const a of audits) {
      await client.query(`
        INSERT INTO audit_logs (user_id, action, details, ip_address)
        VALUES ($1, $2, $3, $4);
      `, a);
    }

    await client.query('COMMIT');
    console.log('Pariksha database seeded successfully with 10+ interconnected records across tables.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seeding error:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seed()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { seed };
