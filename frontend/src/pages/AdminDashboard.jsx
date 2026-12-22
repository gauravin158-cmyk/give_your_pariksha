import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import StatusBadge from '../components/StatusBadge';
import UserModal from '../components/admin/UserModal';
import ResetPasswordModal from '../components/admin/ResetPasswordModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatDateTime, formatLockoutCountdown } from '../utils/api';

export default function AdminDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('users');
  const [summary, setSummary] = useState({});
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [userSearch, setUserSearch] = useState('');

  const [lockouts, setLockouts] = useState([]);
  const [perUserFailed, setPerUserFailed] = useState([]);
  const [loginAttempts, setLoginAttempts] = useState([]);
  const [examMonitoring, setExamMonitoring] = useState([]);
  const [malpractice, setMalpractice] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  const [dbTables, setDbTables] = useState([]);
  const [activeDbTable, setActiveDbTable] = useState('users');
  const [dbColumns, setDbColumns] = useState([]);
  const [dbRows, setDbRows] = useState([]);
  const [dbSearch, setDbSearch] = useState('');

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDbTable = useCallback(
    async (tableName) => {
      setActiveDbTable(tableName);
      try {
        const data = await apiFetch(`/api/admin/database/${tableName}`);
        setDbColumns(data.columns || []);
        setDbRows(data.rows || []);
      } catch (err) {
        showToast(err.message, 'danger');
      }
    },
    [showToast]
  );

  const loadAll = useCallback(async () => {
    try {
      const [dashData, usersData, secData, examsData, subData, dbSummary] = await Promise.all([
        apiFetch('/api/admin/dashboard'),
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/security'),
        apiFetch('/api/faculty/exams'),
        apiFetch('/api/faculty/submissions'),
        apiFetch('/api/admin/database-summary'),
      ]);

      setSummary(dashData.summary || {});
      setUsers(usersData.users || []);
      setLockouts(secData.lockouts || []);
      setPerUserFailed(secData.perUserFailed || []);
      setLoginAttempts(secData.loginAttempts || []);
      setExamMonitoring(secData.examMonitoring || []);
      setMalpractice(secData.malpractice || []);
      setAuditLogs(secData.auditLogs || []);
      setExams(examsData.exams || []);
      setSubmissions(subData.submissions || []);
      setDbTables(dbSummary.tables || []);

      await loadDbTable(activeDbTable);
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }, [activeDbTable, loadDbTable, showToast]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live lockout countdown ticker
  useEffect(() => {
    const hasActive = lockouts.some((l) => l.lockout_status === 'active' && l.remaining_seconds > 0);
    if (!hasActive) return undefined;
    const ticker = setInterval(() => {
      setLockouts((prev) =>
        prev.map((l) =>
          l.lockout_status === 'active' && l.remaining_seconds > 0
            ? { ...l, remaining_seconds: l.remaining_seconds - 1 }
            : l
        )
      );
    }, 1000);
    return () => clearInterval(ticker);
  }, [lockouts.length]);

  const handleUnlock = async (lockoutId) => {
    try {
      await apiFetch(`/api/admin/lockouts/${lockoutId}/unlock`, { method: 'POST' });
      showToast('Account unlocked.', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Remove user "${u.name}" permanently?`)) return;
    try {
      await apiFetch(`/api/admin/users/${u.user_id}`, { method: 'DELETE' });
      showToast('User removed.', 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const handleExamStatusChange = async (examId, newStatus) => {
    try {
      await apiFetch(`/api/faculty/exams/${examId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus }),
      });
      showToast('Examination status updated.', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'ALL' && u.role_name !== roleFilter) return false;
    const q = userSearch.trim().toLowerCase();
    if (q) {
      const hay = `${u.name} ${u.email} ${u.srn || ''} ${u.division || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredDbRows = dbSearch.trim()
    ? dbRows.filter((r) => JSON.stringify(r).toLowerCase().includes(dbSearch.trim().toLowerCase()))
    : dbRows;

  return (
    <div className="min-vh-100 d-flex flex-column">
      <Navbar
        icon="bi-shield-lock-fill"
        brandTo="/admin"
        badgeText="Administrator Portal"
        badgeClass="bg-danger"
        userMeta={`${user?.srn || 'ADM'} • ${user?.email || ''}`}
        extraActions={
          <button
            className="btn btn-outline-light btn-sm"
            type="button"
            onClick={loadAll}
            title="Refresh"
          >
            <i className="bi bi-arrow-clockwise" />
          </button>
        }
      />

      <main className="container-fluid px-4 py-4">
        {/* KPI Row */}
        <div className="row g-3 mb-4">
          <div className="col-6 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Total Users</div>
              <div className="fs-3 fw-bold text-primary">{summary.total_users ?? 0}</div>
              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                {summary.total_students ?? 0} Students • {summary.total_faculty ?? 0} Faculty
              </div>
            </div>
          </div>
          <div className="col-6 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Active Lockouts</div>
              <div className="fs-3 fw-bold text-danger">{summary.active_lockouts ?? 0}</div>
            </div>
          </div>
          <div className="col-6 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Login Attempts</div>
              <div className="fs-3 fw-bold text-dark">{summary.total_login_attempts ?? 0}</div>
              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                {summary.successful_logins ?? 0} Success
              </div>
            </div>
          </div>
          <div className="col-6 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Failed Logins</div>
              <div className="fs-3 fw-bold text-warning">{summary.failed_logins ?? 0}</div>
            </div>
          </div>
          <div className="col-6 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Exams (Active/Tot)</div>
              <div className="fs-3 fw-bold text-success">
                {summary.active_exams ?? 0} / {summary.total_exams ?? 0}
              </div>
            </div>
          </div>
          <div className="col-6 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Malpractice Events</div>
              <div className="fs-3 fw-bold text-danger">{summary.total_malpractice ?? 0}</div>
            </div>
          </div>
        </div>

        <ul className="nav nav-pills nav-pills-pariksha gap-2 mb-3 flex-wrap" role="tablist">
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'users' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('users')}
            >
              <i className="bi bi-people-fill me-1" />
              Users &amp; Passwords
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'security' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('security')}
            >
              <i className="bi bi-lock-fill me-1" />
              Login &amp; Lockout Monitoring
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'monitor' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('monitor')}
            >
              <i className="bi bi-activity me-1" />
              Exam, Malpractice &amp; Audit Logs
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'exams' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('exams')}
            >
              <i className="bi bi-journal-text me-1" />
              Exams, Attendance &amp; Results
            </button>
          </li>
          <li className="nav-item">
            <button
              className={`nav-link ${activeTab === 'db' ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab('db')}
            >
              <i className="bi bi-database-fill me-1" />
              Database Viewer (PostgreSQL)
            </button>
          </li>
        </ul>

        {loading ? (
          <div className="card card-panel p-4 text-center text-muted small">
            Loading admin dashboard...
          </div>
        ) : activeTab === 'users' ? (
          <div className="card card-panel p-3">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <h2 className="h5 fw-bold mb-0 me-2">User Accounts</h2>
                <select
                  className="form-select form-select-sm"
                  style={{ width: 150 }}
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                >
                  <option value="ALL">All Roles</option>
                  <option value="Student">Students</option>
                  <option value="Faculty">Faculty</option>
                  <option value="Admin">Admins</option>
                </select>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  style={{ width: 220 }}
                  placeholder="Search name, email, SRN..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>
              <button
                className="btn btn-primary btn-sm fw-semibold"
                onClick={() => {
                  setEditingUser(null);
                  setUserModalOpen(true);
                }}
              >
                <i className="bi bi-person-plus-fill me-1" />
                Add Student / Faculty
              </button>
            </div>

            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name &amp; Email</th>
                    <th>SRN / ID</th>
                    <th>Division</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Failed Streak</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.user_id}>
                      <td>{u.user_id}</td>
                      <td>
                        <div className="fw-semibold">{u.name}</div>
                        <div className="small text-muted">{u.email}</div>
                      </td>
                      <td>
                        <code>{u.srn || '-'}</code>
                      </td>
                      <td>{u.division}</td>
                      <td>
                        <span
                          className={`badge ${
                            u.role_name === 'Admin'
                              ? 'bg-danger'
                              : u.role_name === 'Faculty'
                              ? 'bg-success'
                              : 'bg-primary'
                          }`}
                        >
                          {u.role_name}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={u.account_status} />
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            u.failed_attempts > 0
                              ? 'bg-warning text-dark'
                              : 'bg-light text-dark border'
                          }`}
                        >
                          {u.failed_attempts}
                        </span>
                      </td>
                      <td className="text-nowrap">
                        <button
                          className="btn btn-outline-primary btn-sm me-1"
                          onClick={() => {
                            setEditingUser(u);
                            setUserModalOpen(true);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="btn btn-outline-warning btn-sm me-1"
                          onClick={() => setResetTarget(u)}
                        >
                          Password
                        </button>
                        {u.account_status === 'locked' && u.lockout_id && (
                          <button
                            className="btn btn-outline-success btn-sm me-1"
                            onClick={() => handleUnlock(u.lockout_id)}
                          >
                            Unlock
                          </button>
                        )}
                        <button
                          className="btn btn-outline-danger btn-sm"
                          onClick={() => handleDeleteUser(u)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'security' ? (
          <div className="row g-3">
            <div className="col-12">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3 text-danger">
                  <i className="bi bi-shield-lock me-1" />
                  Account Lockouts (24-Hour Per-Account Lockout)
                </h2>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Role</th>
                        <th>Locked At</th>
                        <th>Unlock At</th>
                        <th>Remaining Time</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lockouts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="text-center text-muted py-3">
                            No lockout records.
                          </td>
                        </tr>
                      ) : (
                        lockouts.map((l) => {
                          const isActive = l.lockout_status === 'active' && l.remaining_seconds > 0;
                          return (
                            <tr key={l.lockout_id}>
                              <td>
                                <div className="fw-semibold">{l.name}</div>
                                <div className="small text-muted">
                                  {l.email} ({l.srn})
                                </div>
                              </td>
                              <td>{l.role_name}</td>
                              <td className="small">{formatDateTime(l.locked_at)}</td>
                              <td className="small">{formatDateTime(l.unlock_at)}</td>
                              <td
                                className={`fw-semibold ${
                                  isActive ? 'text-danger' : 'text-muted'
                                }`}
                              >
                                {isActive
                                  ? formatLockoutCountdown(l.remaining_seconds)
                                  : 'Expired / Unlocked'}
                              </td>
                              <td>
                                <StatusBadge status={l.lockout_status} />
                              </td>
                              <td>
                                {isActive ? (
                                  <button
                                    className="btn btn-sm btn-success"
                                    onClick={() => handleUnlock(l.lockout_id)}
                                  >
                                    Unlock Account
                                  </button>
                                ) : (
                                  '-'
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="col-lg-5">
              <div className="card card-panel p-3">
                <h2 className="h6 fw-bold mb-3">Failed Login Attempts by Account</h2>
                <div className="table-responsive" style={{ maxHeight: 400 }}>
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Status</th>
                        <th>Streak</th>
                        <th>Failed</th>
                        <th>Success</th>
                      </tr>
                    </thead>
                    <tbody>
                      {perUserFailed.map((u, i) => (
                        <tr key={u.user_id || i}>
                          <td>
                            <div className="fw-semibold">{u.name}</div>
                            <div className="small text-muted">{u.email}</div>
                          </td>
                          <td>
                            <StatusBadge status={u.account_status} />
                          </td>
                          <td>
                            <span className="badge bg-warning text-dark">
                              {u.current_failed_streak}
                            </span>
                          </td>
                          <td className="text-danger fw-semibold">{u.total_failed_history}</td>
                          <td className="text-success fw-semibold">{u.total_success_history}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="col-lg-7">
              <div className="card card-panel p-3">
                <h2 className="h6 fw-bold mb-3">Recent Login Attempts (Success &amp; Failed)</h2>
                <div className="table-responsive" style={{ maxHeight: 400 }}>
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Identifier</th>
                        <th>Status</th>
                        <th>IP Address</th>
                        <th>Count</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loginAttempts.map((la, i) => (
                        <tr key={la.attempt_id || i}>
                          <td className="small">{formatDateTime(la.attempt_time)}</td>
                          <td className="small fw-semibold">{la.identifier}</td>
                          <td>
                            <StatusBadge status={la.status} />
                          </td>
                          <td className="small">
                            <code>{la.ip_address || '-'}</code>
                          </td>
                          <td>{la.failed_attempt_count}</td>
                          <td className="small text-muted">{la.reason || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'monitor' ? (
          <div className="row g-3">
            <div className="col-12">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3">Examination Activity Monitoring</h2>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Examination</th>
                        <th>Subject</th>
                        <th>Status</th>
                        <th>Attending Now</th>
                        <th>Attendance (Present)</th>
                        <th>Submissions</th>
                        <th>Terminated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {examMonitoring.map((ex, i) => (
                        <tr key={ex.exam_id || i}>
                          <td className="fw-semibold">{ex.exam_name}</td>
                          <td>{ex.subject}</td>
                          <td>
                            <StatusBadge status={ex.status} />
                          </td>
                          <td>
                            <span className="badge bg-light text-dark border">
                              {ex.attending_now}
                            </span>
                          </td>
                          <td>{ex.attendance_count}</td>
                          <td>{ex.submissions_count}</td>
                          <td>
                            <span className="badge bg-danger">{ex.terminated_count}</span>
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
                <h2 className="h6 fw-bold mb-3 text-danger">Malpractice Records</h2>
                <div className="table-responsive" style={{ maxHeight: 400 }}>
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Student</th>
                        <th>Exam</th>
                        <th>Event</th>
                        <th>Warn #</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {malpractice.map((m, i) => (
                        <tr key={m.event_id || i}>
                          <td className="small">{formatDateTime(m.event_time)}</td>
                          <td>
                            {m.student_name} ({m.srn})
                          </td>
                          <td className="small">{m.exam_name}</td>
                          <td>
                            <code>{m.event_type}</code>
                          </td>
                          <td>
                            <span className="badge bg-warning text-dark">{m.warning_number}</span>
                          </td>
                          <td className="small">{m.action_taken}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="col-lg-6">
              <div className="card card-panel p-3">
                <h2 className="h6 fw-bold mb-3">System Security &amp; Audit Logs</h2>
                <div className="table-responsive" style={{ maxHeight: 400 }}>
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Timestamp</th>
                        <th>Actor</th>
                        <th>Action</th>
                        <th>Details</th>
                        <th>IP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((a, i) => (
                        <tr key={a.log_id || i}>
                          <td className="small">{formatDateTime(a.timestamp)}</td>
                          <td className="small">{a.actor_name || 'System'}</td>
                          <td>
                            <code>{a.action}</code>
                          </td>
                          <td className="small">{a.details || '-'}</td>
                          <td className="small">
                            <code>{a.ip_address || '-'}</code>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'exams' ? (
          <div className="row g-3">
            <div className="col-12">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3">All Examinations &amp; Schedules</h2>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>ID &amp; Name</th>
                        <th>Subject</th>
                        <th>Window</th>
                        <th>Division</th>
                        <th>Status</th>
                        <th>Manage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exams.map((ex) => (
                        <tr key={ex.exam_id}>
                          <td className="fw-semibold">
                            #{ex.exam_id} {ex.exam_name}
                          </td>
                          <td>{ex.subject}</td>
                          <td className="small">
                            {formatDateTime(ex.start_time)} &rarr; {formatDateTime(ex.end_time)}
                          </td>
                          <td>{ex.assigned_division}</td>
                          <td>
                            <StatusBadge status={ex.status} />
                          </td>
                          <td>
                            <select
                              className="form-select form-select-sm d-inline-block"
                              style={{ width: 130 }}
                              value={ex.status}
                              onChange={(e) => handleExamStatusChange(ex.exam_id, e.target.value)}
                            >
                              {['draft', 'scheduled', 'active', 'completed', 'cancelled'].map(
                                (st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                )
                              )}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="col-12">
              <div className="card card-panel p-3">
                <h2 className="h5 fw-bold mb-3">Attendance &amp; Results Records</h2>
                <div className="table-responsive">
                  <table className="table table-sm table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Examination</th>
                        <th>Attendance</th>
                        <th>Session Status</th>
                        <th>Marks</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {submissions.map((r, i) => (
                        <tr key={r.session_id || i}>
                          <td>
                            {r.student_name} ({r.srn})
                          </td>
                          <td>{r.exam_name}</td>
                          <td>
                            <StatusBadge status={r.attendance_status || 'Present'} />
                          </td>
                          <td>
                            <StatusBadge status={r.session_status} />
                          </td>
                          <td>
                            {r.marks !== null
                              ? `${r.marks}/${r.maximum_marks} (${r.percentage}%)`
                              : '-'}
                          </td>
                          <td>{r.result_status ? <StatusBadge status={r.result_status} /> : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="card card-panel p-3">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div>
                <h2 className="h5 fw-bold mb-0">PostgreSQL Database Viewer</h2>
                <div className="small text-muted">
                  Inspect live relational tables, primary/foreign keys, and sample records.
                </div>
              </div>
              <input
                type="text"
                className="form-control form-control-sm"
                style={{ width: 240 }}
                placeholder="Filter rows in selected table..."
                value={dbSearch}
                onChange={(e) => setDbSearch(e.target.value)}
              />
            </div>

            <div className="d-flex flex-wrap gap-2 mb-3">
              {dbTables.map((t) => (
                <button
                  key={t.table}
                  type="button"
                  className={`btn btn-sm ${
                    t.table === activeDbTable
                      ? 'btn-primary fw-semibold'
                      : 'btn-outline-secondary'
                  }`}
                  onClick={() => loadDbTable(t.table)}
                >
                  {t.table} <span className="badge bg-light text-dark ms-1">{t.count}</span>
                </button>
              ))}
            </div>

            <div className="table-responsive" style={{ maxHeight: 500 }}>
              <table className="table table-sm table-bordered table-hover align-middle mb-0">
                <thead>
                  <tr>
                    {dbColumns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dbColumns.length === 0 ? (
                    <tr>
                      <td className="text-muted text-center py-3">No columns</td>
                    </tr>
                  ) : filteredDbRows.length === 0 ? (
                    <tr>
                      <td colSpan={dbColumns.length} className="text-center text-muted py-3">
                        No matching records
                      </td>
                    </tr>
                  ) : (
                    filteredDbRows.map((row, idx) => (
                      <tr key={idx}>
                        {dbColumns.map((c) => {
                          let val = row[c];
                          if (val !== null && typeof val === 'object') val = JSON.stringify(val);
                          return (
                            <td
                              key={c}
                              className="small"
                              style={{ maxWidth: 260, overflowWrap: 'anywhere' }}
                            >
                              {val === null || val === undefined ? 'NULL' : String(val)}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <UserModal
        open={userModalOpen}
        editUser={editingUser}
        onClose={() => setUserModalOpen(false)}
        onSaved={loadAll}
      />

      <ResetPasswordModal target={resetTarget} onClose={() => setResetTarget(null)} />
    </div>
  );
}
