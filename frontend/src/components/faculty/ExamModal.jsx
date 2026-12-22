import React, { useEffect, useState } from 'react';
import { apiFetch, toLocalInput } from '../../utils/api';
import { useToast } from '../../context/ToastContext';

const DEFAULT_INSTRUCTIONS =
  'Solve each problem in C or C++ using stdin/stdout. You can run and retry failed test cases until time ends.';

export default function ExamModal({ open, exam, onClose, onSaved }) {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    exam_name: '',
    subject: 'DSA',
    exam_date: '',
    start_time: '',
    end_time: '',
    duration: 60,
    maximum_marks: 30,
    assigned_division: 'ALL',
    status: 'active',
    instructions: DEFAULT_INSTRUCTIONS,
    copy_paste_restricted: true,
    camera_monitoring_enabled: false,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (exam) {
      setForm({
        exam_name: exam.exam_name || '',
        subject: exam.subject === 'DAA' ? 'DAA' : 'DSA',
        exam_date: String(exam.exam_date || '').slice(0, 10),
        start_time: toLocalInput(exam.start_time),
        end_time: toLocalInput(exam.end_time),
        duration: exam.duration ?? 60,
        maximum_marks: exam.maximum_marks ?? 30,
        assigned_division: exam.assigned_division || 'ALL',
        status: exam.status || 'active',
        instructions: exam.instructions || '',
        copy_paste_restricted: Boolean(exam.copy_paste_restricted),
        camera_monitoring_enabled: Boolean(exam.camera_monitoring_enabled),
      });
    } else {
      const today = new Date();
      setForm({
        exam_name: '',
        subject: 'DSA',
        exam_date: today.toISOString().slice(0, 10),
        start_time: toLocalInput(today.toISOString()),
        end_time: toLocalInput(new Date(today.getTime() + 3 * 3600000).toISOString()),
        duration: 60,
        maximum_marks: 30,
        assigned_division: 'ALL',
        status: 'active',
        instructions: DEFAULT_INSTRUCTIONS,
        copy_paste_restricted: true,
        camera_monitoring_enabled: false,
      });
    }
  }, [open, exam]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      exam_name: form.exam_name.trim(),
      subject: form.subject,
      exam_date: form.exam_date,
      start_time: new Date(form.start_time).toISOString(),
      end_time: new Date(form.end_time).toISOString(),
      duration: Number(form.duration),
      maximum_marks: Number(form.maximum_marks),
      assigned_division: form.assigned_division,
      status: form.status,
      instructions: form.instructions.trim(),
      copy_paste_restricted: Boolean(form.copy_paste_restricted),
      camera_monitoring_enabled: Boolean(form.camera_monitoring_enabled),
    };

    try {
      if (exam?.exam_id) {
        await apiFetch(`/api/faculty/exams/${exam.exam_id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Assessment updated.', 'success');
      } else {
        await apiFetch('/api/faculty/exams', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Assessment created and students notified.', 'success');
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
      <div className="modal-dialog modal-lg">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title fw-bold">
              {exam ? `Edit Assessment #${exam.exam_id}` : 'Create DSA / DAA Assessment'}
            </h5>
            <button type="button" className="btn-close" onClick={onClose} />
          </div>
          <form onSubmit={handleSubmit}>
            <div className="modal-body">
              <div className="row g-3">
                <div className="col-md-7">
                  <label className="form-label small fw-semibold">Assessment Name</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. DSA Coding Lab 2"
                    value={form.exam_name}
                    onChange={(e) => setForm({ ...form, exam_name: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-5">
                  <label className="form-label small fw-semibold">Course</label>
                  <select
                    className="form-select"
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    required
                  >
                    <option value="DSA">DSA — Data Structures &amp; Algorithms</option>
                    <option value="DAA">DAA — Design &amp; Analysis of Algorithms</option>
                  </select>
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Exam Date</label>
                  <input
                    type="date"
                    className="form-control"
                    value={form.exam_date}
                    onChange={(e) => setForm({ ...form, exam_date: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Start Time</label>
                  <input
                    type="datetime-local"
                    className="form-control"
                    value={form.start_time}
                    onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">End Time</label>
                  <input
                    type="datetime-local"
                    className="form-control"
                    value={form.end_time}
                    onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Duration (mins)</label>
                  <input
                    type="number"
                    className="form-control"
                    min={5}
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Maximum Marks</label>
                  <input
                    type="number"
                    className="form-control"
                    min={1}
                    value={form.maximum_marks}
                    onChange={(e) => setForm({ ...form, maximum_marks: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Assigned Division</label>
                  <select
                    className="form-select"
                    value={form.assigned_division}
                    onChange={(e) => setForm({ ...form, assigned_division: e.target.value })}
                  >
                    <option value="ALL">ALL Divisions</option>
                    <option value="CSE-A">CSE-A</option>
                    <option value="CSE-B">CSE-B</option>
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Status</label>
                  <select
                    className="form-select"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    <option value="active">active</option>
                    <option value="scheduled">scheduled</option>
                    <option value="completed">completed</option>
                    <option value="draft">draft</option>
                    <option value="cancelled">cancelled</option>
                  </select>
                </div>
                <div className="col-12">
                  <label className="form-label small fw-semibold">Instructions</label>
                  <textarea
                    className="form-control"
                    rows={2}
                    value={form.instructions}
                    onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="exCopyPaste"
                      checked={form.copy_paste_restricted}
                      onChange={(e) =>
                        setForm({ ...form, copy_paste_restricted: e.target.checked })
                      }
                    />
                    <label className="form-check-label small" htmlFor="exCopyPaste">
                      Restrict Copy/Paste outside editor
                    </label>
                  </div>
                </div>
                <div className="col-md-6">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="exCamera"
                      checked={form.camera_monitoring_enabled}
                      onChange={(e) =>
                        setForm({ ...form, camera_monitoring_enabled: e.target.checked })
                      }
                    />
                    <label className="form-check-label small" htmlFor="exCamera">
                      Enable Camera Monitoring (future hook)
                    </label>
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary fw-semibold" disabled={saving}>
                {saving ? 'Saving...' : 'Save Assessment'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
