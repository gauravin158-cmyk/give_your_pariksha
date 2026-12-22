require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./pool');
const { initDb } = require('./init');

async function seed() {
  await initDb();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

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
        test_cases,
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
      ('Student', 'Can register, attend DSA/DAA coding exams, test code against visible/hidden test cases, view results and attendance'),
      ('Faculty', 'Can create/manage DSA & DAA exams, add C/C++ questions with visible & hidden test cases, evaluate and monitor exams'),
      ('Admin', 'Full control over users, passwords, roles, security logs, lockouts, and database records')
      RETURNING role_id, role_name;
    `);
    const roleMap = {};
    for (const r of roleRes.rows) roleMap[r.role_name] = r.role_id;

    const adminHash = await bcrypt.hash('Admin@123', 10);
    const facultyHash = await bcrypt.hash('Faculty@123', 10);
    const studentHash = await bcrypt.hash('Student@123', 10);

    // 2. Users (1 Admin, 3 Faculty, 11 Students = 15 users)
    const usersData = [
      ['Dr. Rajesh Nair', 'admin@pariksha.edu', 'ADM001', 'ADMIN', adminHash, roleMap.Admin, 'active', 0],
      ['Prof. Ananya Sharma', 'ananya.sharma@pariksha.edu', 'FAC001', 'CSE-A', facultyHash, roleMap.Faculty, 'active', 0],
      ['Prof. Vikram Deshmukh', 'vikram.d@pariksha.edu', 'FAC002', 'CSE-B', facultyHash, roleMap.Faculty, 'active', 0],
      ['Prof. Meera Iyer', 'meera.iyer@pariksha.edu', 'FAC003', 'CSE-A', facultyHash, roleMap.Faculty, 'active', 0],
      ['Aarav Kulkarni', 'aarav@pariksha.edu', 'PES1UG24CS001', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Diya Patel', 'diya@pariksha.edu', 'PES1UG24CS002', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Rohan Verma', 'rohan@pariksha.edu', 'PES1UG24CS003', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Sneha Reddy', 'sneha@pariksha.edu', 'PES1UG24CS004', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Karthik Rao', 'karthik@pariksha.edu', 'PES1UG24CS005', 'CSE-A', studentHash, roleMap.Student, 'active', 0],
      ['Priya Menon', 'priya@pariksha.edu', 'PES1UG24CS006', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Aditya Joshi', 'aditya@pariksha.edu', 'PES1UG24CS007', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Neha Gupta', 'neha@pariksha.edu', 'PES1UG24CS008', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Siddharth Malhotra', 'siddharth@pariksha.edu', 'PES1UG24CS009', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
      ['Tanvi Deshpande', 'tanvi@pariksha.edu', 'PES1UG24CS010', 'CSE-B', studentHash, roleMap.Student, 'active', 0],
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

    // 3. Account Lockouts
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

    // 5. Exams (ONLY 2 Courses: DSA & DAA — 10 exams total, 2 live right now!)
    const examsData = [
      // Live Now (3-hour window max)
      ['DSA Live Coding Assessment — Arrays, Stacks & Subarrays', 'DSA', 'Write C or C++ solutions reading from stdin and printing to stdout. You can run your code and retry failed test cases until the timer ends.', 0, -0.5, 2.5, 60, 30, 'ALL', 'active', true, false, fac1],
      ['DAA Live Coding Challenge — Greedy, Binary Search & DP', 'DAA', 'Implement optimal C/C++ algorithms. Visible and hidden test cases will validate time/edge cases. Retry freely until submission.', 0, -0.5, 2.5, 60, 30, 'ALL', 'active', true, false, fac2],
      // Upcoming (1 starting in ~12 mins for 15-min reminder demo!)
      ['DSA — Trees, Queues & Hashing Lab Test', 'DSA', 'Solve C/C++ tree and queue problems within 45 minutes.', 0, 0.2, 2.2, 45, 20, 'CSE-A', 'scheduled', true, false, fac1],
      ['DAA — Dynamic Programming & Knapsack Midterm', 'DAA', 'Solve classic DP optimization problems in C or C++.', 1, 24, 26, 60, 30, 'ALL', 'scheduled', true, false, fac2],
      ['DSA — Graphs & Shortest Path Coding Quiz', 'DSA', 'BFS/DFS and graph traversal implementation in C/C++.', 2, 48, 50, 45, 20, 'CSE-B', 'scheduled', true, false, fac1],
      // Completed
      ['DSA — Searching & Recursion Fundamentals', 'DSA', 'Completed C/C++ coding evaluation on recursion and searching.', -10, -240, -238, 45, 20, 'ALL', 'completed', true, false, fac1],
      ['DSA — Linked Lists & Stack Applications', 'DSA', 'Completed C/C++ lab on pointer manipulation and balanced parentheses.', -7, -168, -166, 45, 20, 'ALL', 'completed', true, false, fac1],
      ['DAA — Divide & Conquer Lab 1', 'DAA', 'Completed merge sort and binary search implementation assessment.', -5, -120, -118, 45, 20, 'CSE-A', 'completed', true, false, fac2],
      ['DAA — Greedy Algorithms & Interval Scheduling', 'DAA', 'Completed greedy scheduling & fractional knapsack problems.', -3, -72, -70, 45, 20, 'ALL', 'completed', true, false, fac2],
      ['DSA — Sliding Window & Kadane Evaluation', 'DSA', 'Completed array optimization coding test in C/C++.', -1, -26, -24, 45, 20, 'ALL', 'completed', true, false, fac1],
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

    // 6. HackerRank-style DSA & DAA C/C++ Coding Questions + Multiple Visible & Hidden Test Cases
    const codingQuestions = [
      // DSA Live Exam (Q1-Q3 -> 30 marks)
      {
        title: 'Two Sum (Zero-Based Indices)',
        text: 'Given an integer N, followed by N integers representing an array A, and an integer target T, find two distinct indices i and j (i < j) such that A[i] + A[j] == T. Print the two indices separated by a space. If no pair exists, print -1.',
        marks: 10,
        difficulty: 'Easy',
        constraints: '2 <= N <= 10^4\n-10^6 <= A[i], T <= 10^6\nGuaranteed at most one valid pair in test inputs.',
        subject: 'DSA',
        creator: fac1,
        starterC: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    int a[10005];\n    for (int i = 0; i < n; i++) scanf("%d", &a[i]);\n    int target;\n    scanf("%d", &target);\n    // Write your solution here\n    printf("-1\\n");\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\n#include <vector>\n#include <unordered_map>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<int> a(n);\n    for (int i = 0; i < n; i++) cin >> a[i];\n    int target;\n    cin >> target;\n    // Write your solution here\n    cout << -1 << "\\n";\n    return 0;\n}\n`,
        testCases: [
          { input: '4\n2 7 11 15\n9', expected: '0 1', hidden: false },
          { input: '3\n3 2 4\n6', expected: '1 2', hidden: false },
          { input: '5\n1 5 9 12 20\n21', expected: '0 4', hidden: true },
          { input: '4\n10 20 30 40\n100', expected: '-1', hidden: true },
        ],
      },
      {
        title: 'Balanced Brackets Checker',
        text: 'Given a string S consisting only of bracket characters (, ), [, ], {, }, determine whether the brackets are properly balanced. Print YES if balanced, otherwise print NO.',
        marks: 10,
        difficulty: 'Medium',
        constraints: '1 <= |S| <= 10^4\nCharacters belong to { (, ), [, ], {, } }',
        subject: 'DSA',
        creator: fac1,
        starterC: `#include <stdio.h>\n#include <string.h>\n\nint main() {\n    char s[10005];\n    if (scanf("%10004s", s) != 1) return 0;\n    // Check balanced brackets using a stack\n    printf("NO\\n");\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\n#include <stack>\n#include <string>\nusing namespace std;\n\nint main() {\n    string s;\n    if (!(cin >> s)) return 0;\n    // Check balanced brackets using std::stack\n    cout << "NO\\n";\n    return 0;\n}\n`,
        testCases: [
          { input: '({[]})', expected: 'YES', hidden: false },
          { input: '([)]', expected: 'NO', hidden: false },
          { input: '{[()()]}', expected: 'YES', hidden: true },
          { input: '(((()', expected: 'NO', hidden: true },
          { input: '}{', expected: 'NO', hidden: true },
        ],
      },
      {
        title: 'Maximum Subarray Sum (Kadane)',
        text: 'Given an integer N and N space-separated integers (which may include negative numbers), find and print the maximum possible sum of a contiguous non-empty subarray.',
        marks: 10,
        difficulty: 'Medium',
        constraints: '1 <= N <= 10^5\n-10^5 <= A[i] <= 10^5',
        subject: 'DSA',
        creator: fac1,
        starterC: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    long long x, best = -1000000000LL, cur = 0;\n    for (int i = 0; i < n; i++) {\n        scanf("%lld", &x);\n        // Implement Kadane's algorithm\n    }\n    printf("%lld\\n", best);\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<long long> a(n);\n    for (int i = 0; i < n; i++) cin >> a[i];\n    // Implement Kadane's algorithm\n    cout << 0 << "\\n";\n    return 0;\n}\n`,
        testCases: [
          { input: '9\n-2 1 -3 4 -1 2 1 -5 4', expected: '6', hidden: false },
          { input: '5\n1 2 3 4 5', expected: '15', hidden: false },
          { input: '4\n-5 -2 -9 -1', expected: '-1', hidden: true },
          { input: '6\n5 -2 3 4 -1 2', expected: '11', hidden: true },
        ],
      },

      // DAA Live Exam (Q4-Q6 -> 30 marks)
      {
        title: 'Binary Search — First Occurrence',
        text: 'Given a sorted non-decreasing array A of N integers and a key K, use Binary Search (O(log N)) to print the 0-based index of the FIRST occurrence of K. Print -1 if K is not present.',
        marks: 10,
        difficulty: 'Easy',
        constraints: '1 <= N <= 10^5\nArray is sorted in non-decreasing order.',
        subject: 'DAA',
        creator: fac2,
        starterC: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    int a[100005];\n    for (int i = 0; i < n; i++) scanf("%d", &a[i]);\n    int k;\n    scanf("%d", &k);\n    // Binary search for first occurrence\n    printf("-1\\n");\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<int> a(n);\n    for (int i = 0; i < n; i++) cin >> a[i];\n    int k;\n    cin >> k;\n    // Binary search for first occurrence\n    cout << -1 << "\\n";\n    return 0;\n}\n`,
        testCases: [
          { input: '7\n1 2 2 2 3 4 5\n2', expected: '1', hidden: false },
          { input: '5\n10 20 30 40 50\n35', expected: '-1', hidden: false },
          { input: '6\n5 5 5 5 5 5\n5', expected: '0', hidden: true },
          { input: '5\n-10 -5 0 3 9\n9', expected: '4', hidden: true },
        ],
      },
      {
        title: 'Activity Selection (Greedy)',
        text: 'Given N activities with their start and finish times, find and print the maximum number of mutually non-overlapping activities that can be performed by a single person. Two activities (s1, f1) and (s2, f2) do not overlap if f1 <= s2.',
        marks: 10,
        difficulty: 'Medium',
        constraints: '1 <= N <= 10^4\nInput format: N, followed by N lines each with start and finish integers.',
        subject: 'DAA',
        creator: fac2,
        starterC: `#include <stdio.h>\n#include <stdlib.h>\n\ntypedef struct { int start, end; } Activity;\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    Activity act[10005];\n    for (int i = 0; i < n; i++) scanf("%d %d", &act[i].start, &act[i].end);\n    // Sort by finish time and select greedily\n    printf("0\\n");\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<pair<int,int>> act(n);\n    for (int i = 0; i < n; i++) cin >> act[i].first >> act[i].second;\n    // Sort by finish time and select greedily\n    cout << 0 << "\\n";\n    return 0;\n}\n`,
        testCases: [
          { input: '6\n1 2\n3 4\n0 6\n5 7\n8 9\n5 9', expected: '4', hidden: false },
          { input: '3\n10 20\n12 25\n20 30', expected: '2', hidden: false },
          { input: '4\n1 10\n2 3\n4 5\n6 7', expected: '3', hidden: true },
          { input: '2\n1 5\n2 4', expected: '1', hidden: true },
        ],
      },
      {
        title: '0/1 Knapsack (Dynamic Programming)',
        text: 'Given N items, each with a weight w[i] and value v[i], and a knapsack of capacity W, print the maximum total value that fits in the knapsack without exceeding capacity W.',
        marks: 10,
        difficulty: 'Hard',
        constraints: '1 <= N <= 100\n1 <= W <= 10^4\nInput: N W, then N weights, then N values.',
        subject: 'DAA',
        creator: fac2,
        starterC: `#include <stdio.h>\n\nint main() {\n    int n, W;\n    if (scanf("%d %d", &n, &W) != 2) return 0;\n    int w[105], v[105];\n    for (int i = 0; i < n; i++) scanf("%d", &w[i]);\n    for (int i = 0; i < n; i++) scanf("%d", &v[i]);\n    // 0/1 Knapsack DP\n    printf("0\\n");\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n, W;\n    if (!(cin >> n >> W)) return 0;\n    vector<int> w(n), v(n);\n    for (int i = 0; i < n; i++) cin >> w[i];\n    for (int i = 0; i < n; i++) cin >> v[i];\n    // 0/1 Knapsack DP\n    cout << 0 << "\\n";\n    return 0;\n}\n`,
        testCases: [
          { input: '3 50\n10 20 30\n60 100 120', expected: '220', hidden: false },
          { input: '4 7\n1 3 4 5\n1 4 5 7', expected: '9', hidden: false },
          { input: '3 4\n4 5 1\n1 2 3', expected: '3', hidden: true },
          { input: '2 3\n5 6\n10 20', expected: '0', hidden: true },
        ],
      },

      // Additional DSA/DAA questions for upcoming & completed exams (Q7-Q10)
      {
        title: 'Count Frequency of Distinct Elements',
        text: 'Given N integers, print the number of distinct integers present in the array.',
        marks: 10,
        difficulty: 'Easy',
        constraints: '1 <= N <= 10^4',
        subject: 'DSA',
        creator: fac1,
        starterC: `#include <stdio.h>\nint main() {\n    int n; scanf("%d", &n);\n    // Write solution\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\n#include <set>\nusing namespace std;\nint main() {\n    int n, x; cin >> n;\n    set<int> s;\n    while (n--) { cin >> x; s.insert(x); }\n    cout << s.size() << "\\n";\n    return 0;\n}\n`,
        testCases: [
          { input: '5\n1 2 2 3 1', expected: '3', hidden: false },
          { input: '4\n5 5 5 5', expected: '1', hidden: true },
        ],
      },
      {
        title: 'Nth Fibonacci Number (DP)',
        text: 'Given an integer N (0 <= N <= 45), compute and print the Nth Fibonacci number where F(0)=0, F(1)=1.',
        marks: 10,
        difficulty: 'Easy',
        constraints: '0 <= N <= 45',
        subject: 'DAA',
        creator: fac2,
        starterC: `#include <stdio.h>\nint main() {\n    int n; scanf("%d", &n);\n    // DP Fibonacci\n    return 0;\n}\n`,
        starterCpp: `#include <iostream>\nusing namespace std;\nint main() {\n    int n; cin >> n;\n    // DP Fibonacci\n    return 0;\n}\n`,
        testCases: [
          { input: '6', expected: '8', hidden: false },
          { input: '10', expected: '55', hidden: true },
          { input: '0', expected: '0', hidden: true },
        ],
      },
      {
        title: 'Reverse an Array In-Place',
        text: 'Given N and N integers, print the array in reverse order separated by spaces.',
        marks: 10,
        difficulty: 'Easy',
        constraints: '1 <= N <= 10^4',
        subject: 'DSA',
        creator: fac1,
        starterC: `#include <stdio.h>\nint main() { return 0; }\n`,
        starterCpp: `#include <iostream>\nusing namespace std;\nint main() { return 0; }\n`,
        testCases: [
          { input: '4\n1 2 3 4', expected: '4 3 2 1', hidden: false },
          { input: '3\n9 8 7', expected: '7 8 9', hidden: true },
        ],
      },
      {
        title: 'Minimum Coin Change (Greedy/DP)',
        text: 'Given N coin denominations and a target amount V, print the minimum number of coins required to make V, or -1 if impossible.',
        marks: 10,
        difficulty: 'Medium',
        constraints: '1 <= N <= 50, 1 <= V <= 10^4',
        subject: 'DAA',
        creator: fac2,
        starterC: `#include <stdio.h>\nint main() { return 0; }\n`,
        starterCpp: `#include <iostream>\nusing namespace std;\nint main() { return 0; }\n`,
        testCases: [
          { input: '3 11\n1 2 5', expected: '3', hidden: false },
          { input: '1 3\n2', expected: '-1', hidden: true },
        ],
      },
    ];

    const qIds = [];
    for (const q of codingQuestions) {
      const qRes = await client.query(
        `INSERT INTO questions (
           title, question_text, marks, question_type, difficulty, constraints,
           starter_code_c, starter_code_cpp, subject, created_by
         ) VALUES ($1, $2, $3, 'coding', $4, $5, $6, $7, $8, $9)
         RETURNING question_id`,
        [q.title, q.text, q.marks, q.difficulty, q.constraints, q.starterC, q.starterCpp, q.subject, q.creator]
      );
      const qid = qRes.rows[0].question_id;
      qIds.push(qid);

      for (let idx = 0; idx < q.testCases.length; idx++) {
        const tc = q.testCases[idx];
        await client.query(
          `INSERT INTO test_cases (question_id, input_data, expected_output, is_hidden, tc_order)
           VALUES ($1, $2, $3, $4, $5)`,
          [qid, tc.input, tc.expected, tc.hidden, idx + 1]
        );
      }
    }

    // Link questions to the 10 DSA & DAA exams
    const examQLinks = [
      [examIds[0], qIds[0], 1], [examIds[0], qIds[1], 2], [examIds[0], qIds[2], 3],
      [examIds[1], qIds[3], 1], [examIds[1], qIds[4], 2], [examIds[1], qIds[5], 3],
      [examIds[2], qIds[6], 1], [examIds[2], qIds[8], 2],
      [examIds[3], qIds[7], 1], [examIds[3], qIds[9], 2], [examIds[3], qIds[5], 3],
      [examIds[4], qIds[1], 1], [examIds[4], qIds[6], 2],
      [examIds[5], qIds[0], 1], [examIds[5], qIds[8], 2],
      [examIds[6], qIds[1], 1], [examIds[6], qIds[6], 2],
      [examIds[7], qIds[3], 1], [examIds[7], qIds[7], 2],
      [examIds[8], qIds[4], 1], [examIds[8], qIds[9], 2],
      [examIds[9], qIds[2], 1], [examIds[9], qIds[0], 2],
    ];
    for (const link of examQLinks) {
      await client.query(`INSERT INTO exam_questions (exam_id, question_id, question_order) VALUES ($1, $2, $3)`, link);
    }

    // 7. Completed Exam Sessions, Answers, Attendance, Results (13 records)
    const completedSessions = [
      { examIdx: 5, student: students[0], status: 'evaluated', tabs: 0, warns: 0, marks: 18, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 14400 },
      { examIdx: 5, student: students[1], status: 'evaluated', tabs: 1, warns: 1, marks: 16, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 14400 },
      { examIdx: 5, student: students[2], status: 'terminated', tabs: 4, warns: 3, marks: 0, max: 20, qPass: 0, qTot: 2, rStatus: 'terminated', minsAgo: 14400 },
      { examIdx: 6, student: students[0], status: 'evaluated', tabs: 0, warns: 0, marks: 20, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 10080 },
      { examIdx: 6, student: students[3], status: 'evaluated', tabs: 2, warns: 2, marks: 14, max: 20, qPass: 1, qTot: 2, rStatus: 'pass', minsAgo: 10080 },
      { examIdx: 6, student: students[4], status: 'evaluated', tabs: 0, warns: 0, marks: 7, max: 20, qPass: 0, qTot: 2, rStatus: 'fail', minsAgo: 10080 },
      { examIdx: 7, student: students[0], status: 'evaluated', tabs: 0, warns: 0, marks: 18, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 7200 },
      { examIdx: 7, student: students[1], status: 'evaluated', tabs: 0, warns: 0, marks: 15, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 7200 },
      { examIdx: 8, student: students[5], status: 'evaluated', tabs: 1, warns: 1, marks: 17, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 4320 },
      { examIdx: 8, student: students[9], status: 'evaluated', tabs: 0, warns: 0, marks: 19, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 4320 },
      { examIdx: 9, student: students[0], status: 'evaluated', tabs: 1, warns: 1, marks: 19, max: 20, qPass: 2, qTot: 2, rStatus: 'pass', minsAgo: 1500 },
      { examIdx: 9, student: students[6], status: 'submitted', tabs: 3, warns: 3, marks: 12, max: 20, qPass: 1, qTot: 2, rStatus: 'pending', minsAgo: 1500 },
      { examIdx: 9, student: students[7], status: 'terminated', tabs: 4, warns: 3, marks: 5, max: 20, qPass: 0, qTot: 2, rStatus: 'terminated', minsAgo: 1500 },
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

    // Seed sample C++ answers for completed sessions
    const examQRes = await client.query(`SELECT eq.exam_id, eq.question_id, q.marks, q.starter_code_cpp FROM exam_questions eq JOIN questions q ON q.question_id = eq.question_id`);
    const qByExam = {};
    for (const row of examQRes.rows) {
      if (!qByExam[row.exam_id]) qByExam[row.exam_id] = [];
      qByExam[row.exam_id].push(row);
    }
    for (const s of sessionIds) {
      const qs = qByExam[s.eId] || [];
      for (const q of qs) {
        await client.query(`
          INSERT INTO answers (session_id, question_id, answer, language, testcases_passed, total_testcases, marks_awarded, is_correct, submitted_at)
          VALUES ($1, $2, $3, 'cpp', 2, 2, $4, true, NOW() - INTERVAL '1 day');
        `, [s.sessId, q.question_id, q.starter_code_cpp, q.marks]);
      }
    }

    // 8. Malpractice Events (11 records)
    const malEvents = [
      [sessionIds[1].sessId, students[1], examIds[5], 'tab_switch', 1, 'warning_issued', 'Switched browser tab during DSA Searching exam'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 1, 'warning_issued', 'Warning 1: Switched away from exam window'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 2, 'warning_issued', 'Warning 2: Second tab switch detected'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 3, 'final_warning_issued', 'Warning 3: Final warning issued'],
      [sessionIds[2].sessId, students[2], examIds[5], 'tab_switch', 4, 'exam_terminated', '4th tab switch - examination automatically terminated'],
      [sessionIds[4].sessId, students[3], examIds[6], 'tab_switch', 1, 'warning_issued', 'Brief window blur detected'],
      [sessionIds[4].sessId, students[3], examIds[6], 'tab_switch', 2, 'warning_issued', 'Second tab switch detected'],
      [sessionIds[8].sessId, students[5], examIds[8], 'copy_paste_attempt', 1, 'blocked_and_logged', 'Attempted Ctrl+C outside code editor'],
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

    // 9. Camera Monitoring baseline (10 records)
    for (let i = 0; i < 10; i++) {
      const s = sessionIds[i];
      await client.query(`
        INSERT INTO camera_monitoring (session_id, student_id, exam_id, camera_status, alert_type, notes)
        VALUES ($1, $2, $3, 'disabled', 'none', 'Camera proctoring disabled for this exam (schema hook ready)');
      `, [s.sessId, s.student, s.eId]);
    }

    // 10. Notifications (12 records)
    const notifList = [
      [students[0], examIds[0], 'DSA Live Coding Assessment is open now! Solve in C or C++ with live test cases.', 'exam_starting', false],
      [students[0], examIds[1], 'DAA Live Coding Challenge is active! Test your Greedy & DP code now.', 'exam_starting', false],
      [students[0], examIds[2], '15-Minute Reminder: DSA — Trees, Queues & Hashing Lab Test starts shortly.', 'reminder_15m', false],
      [students[0], examIds[9], 'Result Published: DSA — Sliding Window & Kadane Evaluation results are available.', 'result_available', true],
      [students[1], examIds[0], 'DSA Live Coding Assessment is live now.', 'exam_starting', false],
      [students[1], examIds[2], '15-Minute Reminder: DSA — Trees, Queues & Hashing Lab Test starts in ~12 mins.', 'reminder_15m', false],
      [students[2], examIds[5], 'Security Alert: DSA — Searching & Recursion was terminated due to 4 tab switches.', 'security_alert', false],
      [students[3], examIds[3], 'Upcoming Exam: DAA — Dynamic Programming & Knapsack Midterm scheduled tomorrow.', 'upcoming_exam', false],
      [students[4], examIds[6], 'Result Published: DSA — Linked Lists & Stack Applications result is ready.', 'result_available', false],
      [students[5], examIds[4], 'Upcoming Exam: DSA — Graphs & Shortest Path Coding Quiz assigned to CSE-B.', 'upcoming_exam', false],
      [students[6], examIds[1], 'DAA Live Coding Challenge is live now.', 'exam_starting', false],
      [students[7], examIds[9], 'Security Alert: DSA — Sliding Window exam was auto-terminated on 4th violation.', 'security_alert', false],
    ];
    for (const n of notifList) {
      await client.query(`
        INSERT INTO notifications (user_id, exam_id, message, notification_type, read_status)
        VALUES ($1, $2, $3, $4, $5);
      `, n);
    }

    // 11. Audit Logs (12 records)
    const audits = [
      [adminId, 'SYSTEM_INITIALIZED', 'Seeded Pariksha database with DSA & DAA C/C++ coding exams and test cases', '127.0.0.1'],
      [adminId, 'USER_CREATED', 'Created faculty account Prof. Ananya Sharma (FAC001 - DSA)', '127.0.0.1'],
      [adminId, 'USER_CREATED', 'Created faculty account Prof. Vikram Deshmukh (FAC002 - DAA)', '127.0.0.1'],
      [adminId, 'ACCOUNT_UNLOCKED', 'Admin unlocked student account Rohan Verma (PES1UG24CS003)', '127.0.0.1'],
      [fac1, 'EXAM_CREATED', 'Created DSA Live Coding Assessment with visible & hidden C/C++ test cases', '192.168.1.14'],
      [fac2, 'EXAM_CREATED', 'Created DAA Live Coding Challenge with visible & hidden C/C++ test cases', '192.168.1.18'],
      [fac1, 'RESULTS_PUBLISHED', 'Published DSA Linked Lists & Stack Applications results', '192.168.1.14'],
      [fac2, 'EXAM_SCHEDULED', 'Scheduled DAA Dynamic Programming Midterm for ALL divisions', '192.168.1.18'],
      [fac2, 'EXAM_EVALUATED', 'Evaluated DAA Greedy Algorithms submissions', '192.168.1.18'],
      [userIds['varun@pariksha.edu'], 'ACCOUNT_LOCKED', 'Account locked for 24h after 4 consecutive failed login attempts', '192.168.1.44'],
      [userIds['rohan@pariksha.edu'], 'EXAM_TERMINATED', 'DSA exam auto-terminated due to 4th tab switch violation', '192.168.1.30'],
      [userIds['neha@pariksha.edu'], 'EXAM_TERMINATED', 'DSA exam auto-terminated due to 4th tab switch violation', '192.168.1.38'],
    ];
    for (const a of audits) {
      await client.query(`INSERT INTO audit_logs (user_id, action, details, ip_address) VALUES ($1, $2, $3, $4);`, a);
    }

    await client.query('COMMIT');
    console.log('Pariksha DSA & DAA database seeded successfully with C/C++ questions and test cases.');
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
