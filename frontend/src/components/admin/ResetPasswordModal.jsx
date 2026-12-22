import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../utils/api';
import { useToast } from '../../context/ToastContext';

export default function ResetPasswordModal({ target, onClose }) {
  const { showToast } = useToast();
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (target) setNewPassword('');
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch(`/api/admin/users/${target.user_id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      showToast(res.message, 'success');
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
      <div className="modal-dialog modal-sm modal-dialog-centered">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title fw-bold">Reset Password</h5>
            <button type="button" className="btn-close" onClick={onClose} />
          </div>
          <form onSubmit={handleSubmit}>
            <div className="modal-body">
              <p className="small text-muted mb-2">Set new password for {target.name}</p>
              <label className="form-label small fw-semibold">New Password</label>
              <input
                type="password"
                className="form-control"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <div className="modal-footer">
              <button
                type="submit"
                className="btn btn-warning fw-semibold w-100"
                disabled={saving}
              >
                {saving ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
