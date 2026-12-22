import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../utils/api';
import { useToast } from '../../context/ToastContext';

export default function UserModal({ open, editUser, onClose, onSaved }) {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    name: '',
    email: '',
    srn: '',
    division: 'CSE-A',
    role_name: 'Student',
    account_status: 'active',
    password: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editUser) {
      setForm({
        name: editUser.name || '',
        email: editUser.email || '',
        srn: editUser.srn || '',
        division: editUser.division || '',
        role_name: editUser.role_name || 'Student',
        account_status: editUser.account_status === 'inactive' ? 'inactive' : 'active',
        password: '',
      });
    } else {
      setForm({
        name: '',
        email: '',
        srn: '',
        division: 'CSE-A',
        role_name: 'Student',
        account_status: 'active',
        password: '',
      });
    }
  }, [open, editUser]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      srn: form.srn.trim(),
      division: form.division.trim(),
      role_name: form.role_name,
    };

    try {
      if (editUser?.user_id) {
        payload.account_status = form.account_status;
        await apiFetch(`/api/admin/users/${editUser.user_id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('User updated.', 'success');
      } else {
        payload.password = form.password;
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('User created.', 'success');
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal d-block"
      tabIndex="-1"
      role="dialog"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
    >
      <div className="modal-dialog">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title fw-bold">
              {editUser ? `Edit User #${editUser.user_id}` : 'Add Student / Faculty / Admin'}
            </h5>
            <button type="button" className="btn-close" onClick={onClose} />
          </div>
          <form onSubmit={handleSubmit}>
            <div className="modal-body">
              <div className="mb-2">
                <label className="form-label small fw-semibold">Full Name</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="mb-2">
                <label className="form-label small fw-semibold">Email</label>
                <input
                  type="email"
                  className="form-control"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
              <div className="row g-2 mb-2">
                <div className="col-6">
                  <label className="form-label small fw-semibold">SRN / Employee ID</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.srn}
                    onChange={(e) => setForm({ ...form, srn: e.target.value })}
                    required
                  />
                </div>
                <div className="col-6">
                  <label className="form-label small fw-semibold">Division</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                  />
                </div>
              </div>
              <div className="row g-2 mb-2">
                <div className="col-6">
                  <label className="form-label small fw-semibold">Role</label>
                  <select
                    className="form-select"
                    value={form.role_name}
                    onChange={(e) => setForm({ ...form, role_name: e.target.value })}
                  >
                    <option value="Student">Student</option>
                    <option value="Faculty">Faculty</option>
                    <option value="Admin">Admin</option>
                  </select>
                </div>
                {editUser && (
                  <div className="col-6">
                    <label className="form-label small fw-semibold">Account Status</label>
                    <select
                      className="form-select"
                      value={form.account_status}
                      onChange={(e) => setForm({ ...form, account_status: e.target.value })}
                    >
                      <option value="active">active</option>
                      <option value="inactive">inactive</option>
                    </select>
                  </div>
                )}
              </div>
              {!editUser && (
                <div className="mb-2">
                  <label className="form-label small fw-semibold">
                    Initial Password (min 6 chars)
                  </label>
                  <input
                    type="password"
                    className="form-control"
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required
                  />
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary fw-semibold" disabled={saving}>
                {saving ? 'Saving...' : 'Save User'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
