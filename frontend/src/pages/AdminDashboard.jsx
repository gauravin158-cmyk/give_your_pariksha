import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import StatusBadge from '../components/StatusBadge';
import UserModal from '../components/admin/UserModal';
import ResetPasswordModal from '../components/admin/ResetPasswordModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../utils/api';

export default function AdminDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [summary, setSummary] = useState({});
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [userSearch, setUserSearch] = useState('');

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [dashData, usersData] = await Promise.all([
        apiFetch('/api/admin/dashboard'),
        apiFetch('/api/admin/users'),
      ]);
      setSummary(dashData.summary || {});
      setUsers(usersData.users || []);
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleUnlock = async (lockoutId) => {
    try {
      await apiFetch(`/api/admin/lockouts/${lockoutId}/unlock`, { method: 'POST' });
      showToast('Account unlocked.', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const handleToggleStatus = async (u) => {
    const nextStatus = u.account_status === 'active' ? 'inactive' : 'active';
    try {
      await apiFetch(`/api/admin/users/${u.user_id}`, {
        method: 'PUT',
        body: JSON.stringify({ account_status: nextStatus }),
      });
      showToast(`Account ${nextStatus === 'active' ? 'activated' : 'deactivated'}.`, 'success');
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

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'ALL' && u.role_name !== roleFilter) return false;
    const q = userSearch.trim().toLowerCase();
    if (q) {
      const hay = `${u.name} ${u.email} ${u.srn || ''} ${u.division || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="min-vh-100 d-flex flex-column">
      <Navbar
        brandTo="/admin"
        badgeText="Admin"
        userMeta={`${user?.srn || 'ADM'} | ${user?.email || ''}`}
        extraActions={
          <button
            className="btn btn-outline-light btn-sm"
            type="button"
            onClick={loadAll}
          >
            Refresh
          </button>
        }
      />

      <main className="container py-4">
        {/* Summary Counts */}
        <div className="row g-3 mb-4">
          <div className="col-6 col-md-4 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Total Users</div>
              <div className="fs-4 fw-bold text-primary">{summary.total_users ?? 0}</div>
              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                {summary.total_students ?? 0} Students, {summary.total_faculty ?? 0} Faculty
              </div>
            </div>
          </div>
          <div className="col-6 col-md-4 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Active Lockouts</div>
              <div className="fs-4 fw-bold text-danger">{summary.active_lockouts ?? 0}</div>
            </div>
          </div>
          <div className="col-6 col-md-4 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Login Attempts</div>
              <div className="fs-4 fw-bold">{summary.total_login_attempts ?? 0}</div>
              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                {summary.successful_logins ?? 0} Successful
              </div>
            </div>
          </div>
          <div className="col-6 col-md-4 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Failed Logins</div>
              <div className="fs-4 fw-bold text-danger">{summary.failed_logins ?? 0}</div>
            </div>
          </div>
          <div className="col-6 col-md-4 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Examinations</div>
              <div className="fs-4 fw-bold">
                {summary.active_exams ?? 0} / {summary.total_exams ?? 0}
              </div>
              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                Active / Total
              </div>
            </div>
          </div>
          <div className="col-6 col-md-4 col-lg-2">
            <div className="card card-stat p-3">
              <div className="text-muted small">Malpractice Events</div>
              <div className="fs-4 fw-bold text-danger">{summary.total_malpractice ?? 0}</div>
            </div>
          </div>
        </div>

        {/* User & Role Management */}
        {loading ? (
          <div className="card card-panel p-4 text-center text-muted small">
            Loading user accounts...
          </div>
        ) : (
          <div className="card card-panel p-3">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <h2 className="h5 fw-bold mb-0 me-2">User &amp; Role Management</h2>
                <select
                  className="form-select form-select-sm"
                  style={{ width: 145 }}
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
                className="btn btn-primary btn-sm"
                type="button"
                onClick={() => {
                  setEditingUser(null);
                  setUserModalOpen(true);
                }}
              >
                Add User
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
                    <th>Failed Attempts</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center text-muted py-3">
                        No matching users found.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.user_id}>
                        <td>{u.user_id}</td>
                        <td>
                          <div className="fw-semibold">{u.name}</div>
                          <div className="small text-muted">{u.email}</div>
                        </td>
                        <td>{u.srn || '-'}</td>
                        <td>{u.division || '-'}</td>
                        <td>{u.role_name}</td>
                        <td>
                          <StatusBadge status={u.account_status} />
                        </td>
                        <td>{u.failed_attempts}</td>
                        <td className="text-nowrap">
                          <button
                            className="btn btn-outline-primary btn-sm me-1"
                            type="button"
                            onClick={() => {
                              setEditingUser(u);
                              setUserModalOpen(true);
                            }}
                          >
                            Edit Role
                          </button>
                          <button
                            className="btn btn-outline-secondary btn-sm me-1"
                            type="button"
                            onClick={() => setResetTarget(u)}
                          >
                            Reset Password
                          </button>
                          {u.account_status === 'locked' && u.lockout_id ? (
                            <button
                              className="btn btn-outline-success btn-sm me-1"
                              type="button"
                              onClick={() => handleUnlock(u.lockout_id)}
                            >
                              Unlock
                            </button>
                          ) : (
                            <button
                              className="btn btn-outline-secondary btn-sm me-1"
                              type="button"
                              onClick={() => handleToggleStatus(u)}
                            >
                              {u.account_status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                          <button
                            className="btn btn-outline-danger btn-sm"
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                          >
                            Remove
                          </button>
                        </td>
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
