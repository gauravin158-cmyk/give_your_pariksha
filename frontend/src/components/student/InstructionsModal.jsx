import React, { useState } from 'react';
import { apiFetch } from '../../utils/api';

export default function InstructionsModal({ data, onClose, onStart }) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  if (!data) return null;

  const { exam: ex, session, windowOpen } = data;
  const isResume = session && session.status === 'in_progress';
  const canStart = isResume || (windowOpen && !session);

  const handleConfirm = async () => {
    setError('');
    setStarting(true);
    try {
      await apiFetch(`/api/student/exams/${ex.exam_id}/start`, { method: 'POST' });
      onStart(ex.exam_id);
    } catch (err) {
      setError(err.message);
      setStarting(false);
    }
  };

  return (
    <>
      <div className="modal d-block" tabIndex="-1" role="dialog" style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}>
        <div className="modal-dialog modal-lg modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header bg-primary text-white">
              <h5 className="modal-title fw-bold">{ex.exam_name}</h5>
              <button type="button" className="btn-close btn-close-white" onClick={onClose} />
            </div>
            <div className="modal-body">
              <div className="row g-2 mb-3 small">
                <div className="col-md-4">
                  <div className="p-2 bg-light rounded">
                    <strong>Course:</strong> {ex.subject}
                  </div>
                </div>
                <div className="col-md-4">
                  <div className="p-2 bg-light rounded">
                    <strong>Duration:</strong> {ex.duration} mins
                  </div>
                </div>
                <div className="col-md-4">
                  <div className="p-2 bg-light rounded">
                    <strong>Max Marks:</strong> {ex.maximum_marks}
                  </div>
                </div>
              </div>
              <div className="alert alert-info small mb-3">{ex.instructions}</div>
              <h6 className="fw-bold small text-uppercase text-muted">
                C / C++ Coding &amp; Proctoring Rules
              </h6>
              <ul className="small mb-3">
                <li>
                  Write your solution in <strong>C (gcc)</strong> or <strong>C++ (g++)</strong>{' '}
                  reading from <code>stdin</code> and printing to <code>stdout</code>.
                </li>
                <li>
                  You can run your code against sample and hidden test cases. If any test case fails,
                  you can keep editing and retrying until the timer reaches <code>00:00</code>.
                </li>
                <li>
                  You will receive a <strong>5-minute warning</strong> before time expires, and the
                  exam auto-submits at <code>00:00</code>.
                </li>
                <li>
                  Your attendance is automatically marked <strong>Present</strong> when you enter
                  the assessment.
                </li>
                <li>
                  Switching browser tabs triggers <strong>Warnings 1, 2, and 3</strong>. The{' '}
                  <strong>4th tab switch</strong> terminates the exam.
                </li>
                <li>
                  {ex.camera_monitoring_enabled
                    ? 'Camera monitoring is enabled for this exam and will request webcam permission.'
                    : 'Camera monitoring is currently disabled for this exam.'}
                </li>
              </ul>
              {error && <div className="alert alert-danger py-2 small">{error}</div>}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-success fw-semibold"
                disabled={!canStart || starting}
                onClick={handleConfirm}
              >
                {starting ? (
                  'Starting...'
                ) : isResume ? (
                  <>
                    <i className="bi bi-arrow-right-circle-fill me-1" />
                    Resume Coding Exam
                  </>
                ) : canStart ? (
                  <>
                    <i className="bi bi-code-square me-1" />
                    Start Coding Exam
                  </>
                ) : (
                  'Outside Scheduled Window'
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
