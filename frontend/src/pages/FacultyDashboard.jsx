import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import StatusBadge from '../components/StatusBadge';
import ExamModal from '../components/faculty/ExamModal';
import QuestionsModal from '../components/faculty/QuestionsModal';
import EvaluateModal from '../components/faculty/EvaluateModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatDateTime } from '../utils/api';

export default function FacultyDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('exams');
  const [stats, setStats] = useState({
    total_exams: 0,
    active_exams: 0,
    submitted_count: 0,
    total_violations: 0,
  });
  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [filterExamId, setFilterExamId] = useState('');
  const [malSummaries, setMalSummaries] = useState([]);
  const [malEvents, setMalEvents] = useState([]);
  const [students, setStudents] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);

  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState(null);
  const [questionsExam, setQuestionsExam] = useState(null);
  const [evalSessionId, setEvalSessionId] = useState(null);

  const loadSubmissions = useCallback(
    async (examId = filterExamId) => {
      try {
        const url = examId ? `/api/faculty/submissions?examId=${examId}` : '/api/faculty/submissions';
        const data = await apiFetch(url);
        setSubmissions(data.submissions || []);
      } catch (err) {
        showToast(err.message, 'danger');
      }
    },
    [filterExamId, showToast]
  );

  const loadAll = useCallback(async () => {
    try {
      const [dashData, examsData, malData, studentsData, reportsData] = await Promise.all([
        apiFetch('/api/faculty/dashboard'),
        apiFetch('/api/faculty/exams'),
        apiFetch('/api/faculty/malpractice'),
        apiFetch('/api/faculty/students'),
        apiFetch('/api/faculty/reports'),
      ]);
      setStats(dashData.stats || {});
      setExams(examsData.exams || []);
      setMalSummaries(malData.studentSummaries || []);
      setMalEvents(malData.events || []);
      setStudents(studentsData.students || []);
      setReports(reportsData.reports || []);
      await loadSubmissions();
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }, [loadSubmissions, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleFilterChange = (val) => {
    setFilterExamId(val);
    loadSubmissions(val);
  };

  const handleDeleteExam = async (examId) => {
    if (!window.confirm('Delete this assessment and all its sessions?')) return;
    try {
      await apiFetch(`/api/faculty/exams/${examId}`, { method: 'DELETE' });
      showToast('Assessment deleted.', 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  return (
    <div className="min-vh-100 d-flex flex-column">
      <Navbar
        icon="bi-code-square"
        brandTo="/faculty"
        badgeText="Faculty Portal (DSA & DAA)"
        badgeClass="bg-success"
        userMeta={`${user?.srn || 'FAC'} • ${user?.email || ''}`}
      />

      <main className="container py-4">
        {/* KPI Row */}
        <div className="row g-3 mb-4">
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">DSA &amp; DAA Exams</div>
              <div className="fs-3 fw-bold text-primary">{stats.total_exams ?? 0}</div>
            </div>
          </div>
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">Active / Live Now</div>
              <div className="fs-3 fw-bold text-success">{stats.active_exams ?? 0}</div>
            </div>
          </div>
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">Submissions</div>
              <div className="fs-3 fw-bold text-secondary">{stats.submitted_count ?? 0}</div>
            </div>
          </div>
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">Malpractice Events</div>
              <div className="fs-3 fw-bold text-danger">{stats.total_violations ?? 0}</div>
            </div>
          </div>
        </div>

        <ul className="nav nav-pills nav-pills-pariksha gap-2 mb-3 flex-wrap" role="tablist">
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'exams' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('exams')}
            >
              <i className="bi bi-terminal-fill me-1" />
              DSA / DAA Exams &amp; Test Cases
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'submissions' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('submissions')}
            >
              <i className="bi bi-check2-square me-1" />
              Attendance &amp; Code Submissions
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'malpractice' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('malpractice')}
            >
              <i className="bi bi-shield-exclamation me-1" />
              Malpractice &amp; Monitoring
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'students' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('students')}
            >
              <i className="bi bi-people me-1" />
              Students &amp; Reports
            </button>
          </li>
        </ul>

        {loading ? (
          <div className="card card-panel p-4 text-center text-muted small">
            Loading faculty dashboard...
          </div>
        ) : activeTab === 'exams' ? (
          <div className="card card-panel p-3">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div>
                <h2 className="h5 fw-bold mb-0">Manage DSA &amp; DAA Coding Assessments</h2>
                <div className="small text-muted">
                  Click &ldquo;Problems &amp; Test Cases&rdquo; to add C/C++ coding challenges with
                  visible and hidden test cases.
                </div>
              </div>
              <button
                className="btn btn-primary btn-sm fw-semibold"
                onClick={() => {
                  setEditingExam(null);
                  setExamModalOpen(true);
                }}
              >
                <i className="bi bi-plus-lg me-1" />
                Create Assessment
              </button>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>ID &amp; Assessment</th>
                    <th>Course</th>
                    <th>Schedule</th>
                    <th>Duration / Marks</th>
                    <th>Division</th>
                    <th>Coding Problems</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {exams.map((ex) => (
                    <tr key={ex.exam_id}>
                      <td>
                        <div className="fw-semibold">
                          #{ex.exam_id} {ex.exam_name}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            ex.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'
                          }`}
                        >
                          {ex.subject}
                        </span>
                      </td>
                      <td className="small">
                        <div>{formatDateTime(ex.start_time)}</div>
                        <div className="text-muted">to {formatDateTime(ex.end_time)}</div>
                      </td>
                      <td>
                        {ex.duration}m / {ex.maximum_marks} marks
                      </td>
                      <td>
                        <span className="badge bg-light text-dark border">
                          {ex.assigned_division}
                        </span>
                      </td>
                      <td>
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => setQuestionsExam(ex)}
                        >
                          {ex.question_count} Problems &amp; Cases
                        </button>
                      </td>
                      <td>
                        <StatusBadge status={ex.status} />
                      </td>
                      <td className="text-nowrap">
                        <button
                          className="btn btn-sm btn-outline-secondary me-1"
                          onClick={() => {
                            setEditingExam(ex);
                            setExamModalOpen(true);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => handleDeleteExam(ex.exam_id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'submissions' ? (
          <div className="card card-panel p-3">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <h2 className="h5 fw-bold mb-0">Student Attendance, Code Submissions &amp; Results</h2>
              <select
                className="form-select form-select-sm"
                style={{ width: 280 }}
                value={filterExamId}
                onChange={(e) => handleFilterChange(e.target.value)}
              >
                <option value="">All Assessments</option>
                {exams.map((ex) => (
                  <option key={ex.exam_id} value={ex.exam_id}>
                    [{ex.subject}] {ex.exam_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Assessment</th>
                    <th>Attendance</th>
                    <th>Session</th>
                    <th>Tab Switches</th>
                    <th>Marks / %</th>
                    <th>Result</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center text-muted py-4">
                        No student submissions found.
                      </td>
                    </tr>
                  ) : (
                    submissions.map((s) => (
                      <tr key={s.session_id}>
                        <td>
                          <div className="fw-semibold">{s.student_name}</div>
                          <div className="small text-muted">
                            {s.srn} • {s.division}
                          </div>
                        </td>
                        <td>{s.exam_name}</td>
                        <td>
                          <StatusBadge status={s.attendance_status || 'Present'} />
                        </td>
                        <td>
                          <StatusBadge status={s.session_status} />
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              s.tab_switch_count >= 4
                                ? 'bg-danger'
                                : s.tab_switch_count > 0
                                ? 'bg-warning text-dark'
                                : 'bg-light text-dark border'
                            }`}
                          >
                            {s.tab_switch_count}
                          </span>
                        </td>
                        <td>
                          {s.marks !== null ? (
                            <>
                              <strong>{s.marks}</strong>/{s.maximum_marks} ({s.percentage}%)
                            </>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td>{s.result_status ? <StatusBadge status={s.result_status} /> : '-'}</td>
                        <td>
                          <button
                            className="btn btn-sm btn-outline-primary"
                            onClick={() => setEvalSessionId(s.session_id)}
                          >
                            View Code / Grade
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'malpractice' ? (
          <div className="row g-3">
            <div className="col-12">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3">
                  Student Violation Summary (Tab Switches, Warnings &amp; Terminations)
                </h2>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>SRN</th>
                        <th>Assessment</th>
                        <th>Tab Switches</th>
                        <th>Warnings</th>
                        <th>Terminated?</th>
                        <th>Last Violation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {malSummaries.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="text-center text-muted py-3">
                            No violations recorded.
                          </td>
                        </tr>
                      ) : (
                        malSummaries.map((m, i) => (
                          <tr key={i}>
                            <td className="fw-semibold">{m.student_name}</td>
                            <td>{m.srn}</td>
                            <td>{m.exam_name}</td>
                            <td>
                              <span className="badge bg-danger">{m.tab_switch_count}</span>
                            </td>
                            <td>{m.warning_count} / 3</td>
                            <td>
                              {m.is_terminated ? (
                                <span className="badge bg-danger">TERMINATED</span>
                              ) : (
                                <span className="badge bg-warning text-dark">Active/Completed</span>
                              )}
                            </td>
                            <td className="small">{formatDateTime(m.last_violation_at)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="col-12">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3">Detailed Malpractice Event Log</h2>
                <div className="table-responsive">
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Student</th>
                        <th>Assessment</th>
                        <th>Event Type</th>
                        <th>Warning #</th>
                        <th>Action Taken</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {malEvents.map((ev, i) => (
                        <tr key={ev.event_id || i}>
                          <td className="small">{formatDateTime(ev.event_time)}</td>
                          <td>
                            {ev.student_name} ({ev.srn})
                          </td>
                          <td>{ev.exam_name}</td>
                          <td>
                            <code>{ev.event_type}</code>
                          </td>
                          <td>
                            <span className="badge bg-warning text-dark">{ev.warning_number}</span>
                          </td>
                          <td>{ev.action_taken}</td>
                          <td className="small text-muted">{ev.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="row g-3">
            <div className="col-lg-6">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3">Registered Students (Read-Only)</h2>
                <div className="table-responsive" style={{ maxHeight: 440 }}>
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>SRN</th>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Division</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((s) => (
                        <tr key={s.user_id || s.srn}>
                          <td className="fw-semibold">{s.srn}</td>
                          <td>{s.name}</td>
                          <td className="small">{s.email}</td>
                          <td>{s.division}</td>
                          <td>
                            <StatusBadge status={s.account_status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div className="col-lg-6">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3">Course Performance Reports</h2>
                <div className="table-responsive" style={{ maxHeight: 440 }}>
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Assessment</th>
                        <th>Present</th>
                        <th>Terminated</th>
                        <th>Avg Marks</th>
                        <th>Pass / Fail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reports.map((r, i) => (
                        <tr key={r.exam_id || i}>
                          <td className="fw-semibold">{r.exam_name}</td>
                          <td>{r.present_count}</td>
                          <td>
                            <span className="badge bg-danger">{r.terminated_count}</span>
                          </td>
                          <td>
                            {r.average_marks} ({r.average_percentage}%)
                          </td>
                          <td>
                            <span className="text-success fw-semibold">{r.pass_count}</span> /{' '}
                            <span className="text-danger fw-semibold">{r.fail_count}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <ExamModal
        open={examModalOpen}
        exam={editingExam}
        onClose={() => setExamModalOpen(false)}
        onSaved={loadAll}
      />

      <QuestionsModal
        exam={questionsExam}
        onClose={() => setQuestionsExam(null)}
        onUpdated={loadAll}
      />

      <EvaluateModal
        sessionId={evalSessionId}
        onClose={() => setEvalSessionId(null)}
        onSaved={loadAll}
      />
    </div>
  );
}
