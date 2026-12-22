import React, { useEffect, useState } from 'react';
import StatusBadge from '../StatusBadge';
import { apiFetch } from '../../utils/api';
import { useToast } from '../../context/ToastContext';

export default function EvaluateModal({ sessionId, onClose, onSaved }) {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [marksMap, setMarksMap] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    apiFetch(`/api/faculty/sessions/${sessionId}/answers`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        const map = {};
        for (const qa of res.questionsAndAnswers || []) {
          map[qa.question_id] =
            qa.marks_awarded !== null && qa.marks_awarded !== undefined ? qa.marks_awarded : 0;
        }
        setMarksMap(map);
      })
      .catch((err) => {
        if (!cancelled) showToast(err.message, 'danger');
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, showToast]);

  if (!sessionId) return null;

  const handleSave = async () => {
    if (!data) return;
    setSaving(true);
    const grades = (data.questionsAndAnswers || []).map((qa) => ({
      question_id: Number(qa.question_id),
      marks_awarded: Number(marksMap[qa.question_id] || 0),
    }));
    try {
      const res = await apiFetch(`/api/faculty/sessions/${sessionId}/evaluate`, {
        method: 'POST',
        body: JSON.stringify({ grades }),
      });
      showToast(`Evaluated: ${res.totalMarks} marks (${res.percentage}%)`, 'success');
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
      <div className="modal-dialog modal-lg modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title fw-bold">Inspect Student Code &amp; Evaluate</h5>
            <button type="button" className="btn-close" onClick={onClose} />
          </div>
          <div className="modal-body">
            {!data ? (
              <div className="text-muted small py-3 text-center">Loading submission...</div>
            ) : (
              <>
                <div className="alert alert-light border small mb-3">
                  <strong>Student:</strong> {data.session.student_name} ({data.session.srn}) &bull;{' '}
                  <strong>Assessment:</strong> {data.session.exam_name} &bull;{' '}
                  <strong>Session:</strong> <StatusBadge status={data.session.status} /> &bull;{' '}
                  <strong>Tab Switches:</strong> {data.session.tab_switch_count}
                </div>
                <div className="d-grid gap-3">
                  {(data.questionsAndAnswers || []).map((qa, idx) => (
                    <div className="border rounded p-3" key={qa.question_id}>
                      <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                        <strong>
                          Q{idx + 1}: {qa.title || qa.question_text}
                        </strong>
                        <div>
                          <span className="badge bg-secondary me-1">
                            {(qa.language || 'cpp').toUpperCase()}
                          </span>
                          <span className="badge bg-light text-dark border me-1">
                            Cases: {qa.testcases_passed || 0} / {qa.total_testcases || 0}
                          </span>
                          <span className="badge bg-light text-dark border">
                            Max: {qa.max_marks}
                          </span>
                        </div>
                      </div>
                      <pre
                        className="bg-light text-dark border p-2 rounded small mb-2"
                        style={{ maxHeight: 220, overflow: 'auto' }}
                      >
                        {qa.answer || '// No code submitted'}
                      </pre>
                      <div className="d-flex align-items-center gap-2">
                        <label className="small fw-semibold mb-0">Marks Awarded:</label>
                        <input
                          type="number"
                          className="form-control form-control-sm"
                          style={{ width: 100 }}
                          min={0}
                          max={qa.max_marks}
                          step="0.5"
                          value={marksMap[qa.question_id] ?? 0}
                          onChange={(e) =>
                            setMarksMap({ ...marksMap, [qa.question_id]: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary fw-semibold"
              disabled={!data || saving}
              onClick={handleSave}
            >
              {saving ? 'Saving...' : 'Save & Publish Result'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
