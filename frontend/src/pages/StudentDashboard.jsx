import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import StatusBadge from '../components/StatusBadge';
import InstructionsModal from '../components/student/InstructionsModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatDate, formatDateTime } from '../utils/api';

export default function StudentDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [exams, setExams] = useState([]);
  const [results, setResults] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [courseFilter, setCourseFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState('exams');
  const [instrData, setInstrData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    try {
      const dash = await apiFetch('/api/student/dashboard');
      setExams(dash.exams || []);
      setResults(dash.results || []);
      setAttendance(dash.attendance || []);
      setNotifications(dash.notifications || []);
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const openInstructions = async (examId) => {
    try {
      const data = await apiFetch(`/api/student/exams/${examId}/instructions`);
      setInstrData(data);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/student/notifications/read', { method: 'POST' });
      showToast('All notifications marked as read.', 'success');
      loadDashboard();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const liveExams = exams.filter(
    (e) => e.window_open && (!e.session_status || e.session_status === 'in_progress')
  );
  const filteredExams = exams.filter(
    (e) => courseFilter === 'ALL' || e.subject === courseFilter
  );
  const evaluatedResults = results.filter((r) => r.result_status !== 'pending');
  const avgPct = evaluatedResults.length
    ? (
        evaluatedResults.reduce((acc, r) => acc + Number(r.percentage || 0), 0) /
        evaluatedResults.length
      ).toFixed(1)
    : '0';
  const unreadCount = notifications.filter((n) => !n.read_status).length;
  const attendedCount = attendance.filter((a) => a.status === 'Present').length;

  return (
    <div className="min-vh-100 d-flex flex-column">
      <Navbar
        icon="bi-code-slash"
        brandTo="/student"
        badgeText="DSA & DAA Coding Portal"
        badgeClass="bg-light text-primary"
        userMeta={`${user?.srn || ''} • ${user?.division || ''}`}
        extraActions={
          <button
            className="btn btn-outline-light btn-sm position-relative"
            type="button"
            onClick={() => setActiveTab('notifications')}
          >
            <i className="bi bi-bell-fill" />
            {unreadCount > 0 && (
              <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">
                {unreadCount}
              </span>
            )}
          </button>
        }
      />

      <main className="container py-4">
        {/* KPI Row */}
        <div className="row g-3 mb-4">
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">Assigned Assessments</div>
              <div className="fs-3 fw-bold text-primary">{exams.length}</div>
            </div>
          </div>
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">Live Open Now</div>
              <div className="fs-3 fw-bold text-success">{liveExams.length}</div>
            </div>
          </div>
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">Exams Attended</div>
              <div className="fs-3 fw-bold text-secondary">{attendedCount}</div>
            </div>
          </div>
          <div className="col-6 col-md-3">
            <div className="card card-stat p-3">
              <div className="text-muted small">Average Score</div>
              <div className="fs-3 fw-bold text-dark">{avgPct}%</div>
            </div>
          </div>
        </div>

        {/* Live Spotlight */}
        {liveExams.length > 0 && (
          <div className="mb-4">
            <h2 className="h6 fw-bold text-success text-uppercase mb-2">
              <i className="bi bi-broadcast me-1" />
              Live Assessments Ready to Solve (C / C++)
            </h2>
            <div className="row g-3">
              {liveExams.map((ex) => (
                <div className="col-md-6" key={ex.exam_id}>
                  <div className="card card-panel border-success p-3 h-100">
                    <div className="d-flex justify-content-between align-items-start mb-2">
                      <span
                        className={`badge ${
                          ex.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'
                        }`}
                      >
                        {ex.subject}
                      </span>
                      <span className="badge bg-success">
                        {ex.session_status === 'in_progress' ? 'In Progress' : 'Live Open Now'}
                      </span>
                    </div>
                    <h3 className="h6 fw-bold mb-1">{ex.exam_name}</h3>
                    <p className="small text-muted mb-3">
                      {ex.question_count} C/C++ Coding Problems &bull; {ex.duration} mins &bull;{' '}
                      {ex.maximum_marks} marks
                    </p>
                    <button
                      className="btn btn-success btn-sm fw-semibold mt-auto"
                      onClick={() => openInstructions(ex.exam_id)}
                    >
                      <i className="bi bi-play-fill me-1" />
                      {ex.session_status === 'in_progress'
                        ? 'Resume Coding Assessment'
                        : 'Read Rules & Start Coding'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <ul className="nav nav-pills nav-pills-pariksha gap-2 mb-3 flex-wrap" role="tablist">
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'exams' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('exams')}
            >
              <i className="bi bi-journal-code me-1" />
              DSA &amp; DAA Examinations
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'results' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('results')}
            >
              <i className="bi bi-award me-1" />
              Results
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'attendance' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('attendance')}
            >
              <i className="bi bi-calendar2-check me-1" />
              Attendance &amp; History
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'notifications' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('notifications')}
            >
              <i className="bi bi-bell me-1" />
              Notifications
            </button>
          </li>
        </ul>

        {loading ? (
          <div className="card card-panel p-4 text-center text-muted small">Loading dashboard...</div>
        ) : activeTab === 'exams' ? (
          <div className="card card-panel p-3">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <h2 className="h5 fw-bold mb-0 me-2">All Scheduled &amp; Completed Assessments</h2>
                <div className="btn-group btn-group-sm" role="group">
                  {['ALL', 'DSA', 'DAA'].map((course) => (
                    <button
                      key={course}
                      type="button"
                      className={`btn ${
                        courseFilter === course ? 'btn-primary active' : 'btn-outline-primary'
                      }`}
                      onClick={() => setCourseFilter(course)}
                    >
                      {course === 'ALL' ? 'All' : course}
                    </button>
                  ))}
                </div>
              </div>
              <button className="btn btn-outline-secondary btn-sm" onClick={loadDashboard}>
                <i className="bi bi-arrow-clockwise me-1" />
                Refresh
              </button>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Course</th>
                    <th>Schedule Window</th>
                    <th>Duration</th>
                    <th>Max Marks</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExams.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-muted py-4">
                        No assessments found for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredExams.map((ex) => {
                      let actionEl;
                      if (ex.session_status === 'in_progress') {
                        actionEl = (
                          <button
                            className="btn btn-sm btn-warning fw-semibold"
                            onClick={() => openInstructions(ex.exam_id)}
                          >
                            Resume Coding
                          </button>
                        );
                      } else if (ex.session_status) {
                        actionEl = (
                          <span className="text-muted small">Already {ex.session_status}</span>
                        );
                      } else if (ex.window_open) {
                        actionEl = (
                          <button
                            className="btn btn-sm btn-success fw-semibold"
                            onClick={() => openInstructions(ex.exam_id)}
                          >
                            Solve in C/C++
                          </button>
                        );
                      } else if (new Date(ex.start_time).getTime() > Date.now()) {
                        actionEl = (
                          <span className="badge bg-light text-dark border">Starts Soon</span>
                        );
                      } else {
                        actionEl = <span className="text-muted small">Window Closed</span>;
                      }

                      return (
                        <tr key={ex.exam_id}>
                          <td>
                            <div className="fw-semibold">{ex.exam_name}</div>
                            <div className="text-muted small">
                              {ex.question_count} C/C++ coding problems &bull; Div:{' '}
                              {ex.assigned_division}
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
                            <div>
                              <strong>Start:</strong> {formatDateTime(ex.start_time)}
                            </div>
                            <div>
                              <strong>End:</strong> {formatDateTime(ex.end_time)}
                            </div>
                          </td>
                          <td>{ex.duration} mins</td>
                          <td>{ex.maximum_marks}</td>
                          <td>
                            <StatusBadge status={ex.session_status || ex.status} />
                          </td>
                          <td>{actionEl}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'results' ? (
          <div className="card card-panel p-3">
            <h2 className="h5 fw-bold mb-3">My Examination Results</h2>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Course</th>
                    <th>Date</th>
                    <th>Marks</th>
                    <th>Percentage</th>
                    <th>Problems Passed</th>
                    <th>Attendance</th>
                    <th>Result Status</th>
                  </tr>
                </thead>
                <tbody>
                  {results.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center text-muted py-4">
                        No examination results yet.
                      </td>
                    </tr>
                  ) : (
                    results.map((r, i) => (
                      <tr key={`${r.exam_id}-${i}`}>
                        <td className="fw-semibold">{r.exam_name}</td>
                        <td>
                          <span
                            className={`badge ${
                              r.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'
                            }`}
                          >
                            {r.subject}
                          </span>
                        </td>
                        <td>{formatDate(r.exam_date)}</td>
                        <td>
                          <strong>{r.marks}</strong> / {r.maximum_marks}
                        </td>
                        <td>{r.percentage}%</td>
                        <td>
                          {r.questions_passed} / {r.total_questions}
                        </td>
                        <td>
                          <StatusBadge status={r.attendance_status || 'Present'} />
                        </td>
                        <td>
                          <StatusBadge status={r.result_status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'attendance' ? (
          <div className="card card-panel p-3">
            <h2 className="h5 fw-bold mb-3">Attendance &amp; Examination History</h2>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Course</th>
                    <th>Exam Date</th>
                    <th>Attendance</th>
                    <th>Start Time</th>
                    <th>Submission Time</th>
                    <th>Session Status</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-muted py-4">
                        No attendance records yet.
                      </td>
                    </tr>
                  ) : (
                    attendance.map((a, i) => (
                      <tr key={`${a.exam_id}-${i}`}>
                        <td className="fw-semibold">{a.exam_name}</td>
                        <td>
                          <span
                            className={`badge ${
                              a.subject === 'DSA' ? 'course-pill-dsa' : 'course-pill-daa'
                            }`}
                          >
                            {a.subject}
                          </span>
                        </td>
                        <td>{formatDate(a.exam_date)}</td>
                        <td>
                          <StatusBadge status={a.status} />
                        </td>
                        <td className="small">{formatDateTime(a.start_time || a.marked_at)}</td>
                        <td className="small">{formatDateTime(a.end_time)}</td>
                        <td>
                          <StatusBadge status={a.session_status || 'recorded'} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="card card-panel p-3">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 className="h5 fw-bold mb-0">Notifications &amp; Reminders</h2>
              <button className="btn btn-outline-primary btn-sm" onClick={handleMarkAllRead}>
                Mark All Read
              </button>
            </div>
            <div className="list-group list-group-flush">
              {notifications.length === 0 ? (
                <div className="text-center text-muted py-4">No notifications.</div>
              ) : (
                notifications.map((n, i) => (
                  <div
                    key={n.notification_id || i}
                    className={`list-group-item d-flex justify-content-between align-items-start ${
                      n.read_status ? '' : 'bg-light'
                    }`}
                  >
                    <div>
                      <span className="badge bg-secondary me-2">{n.notification_type}</span>
                      <span className={n.read_status ? 'text-muted' : 'fw-semibold'}>
                        {n.message}
                      </span>
                    </div>
                    <small className="text-muted ms-3 text-nowrap">
                      {formatDateTime(n.created_at)}
                    </small>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      <InstructionsModal
        data={instrData}
        onClose={() => setInstrData(null)}
        onStart={(examId) => {
          setInstrData(null);
          navigate(`/exam/${examId}`);
        }}
      />
    </div>
  );
}
