import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../utils/api';
import { useToast } from '../../context/ToastContext';

const DEFAULT_C = `#include <stdio.h>\n\nint main() {\n    // Read input from stdin and print output to stdout\n    return 0;\n}\n`;
const DEFAULT_CPP = `#include <iostream>\nusing namespace std;\n\nint main() {\n    // Read input from stdin and print output to stdout\n    return 0;\n}\n`;

const emptyQuestion = () => ({
  editId: null,
  title: '',
  difficulty: 'Medium',
  marks: 10,
  question_text: '',
  constraints: '',
  starter_code_c: DEFAULT_C,
  starter_code_cpp: DEFAULT_CPP,
  testCases: [
    { input_data: '', expected_output: '', is_hidden: false },
    { input_data: '', expected_output: '', is_hidden: true },
  ],
});

export default function QuestionsModal({ exam, onClose, onUpdated }) {
  const { showToast } = useToast();
  const [questions, setQuestions] = useState([]);
  const [form, setForm] = useState(emptyQuestion());
  const [saving, setSaving] = useState(false);

  const loadQuestions = useCallback(async () => {
    if (!exam) return;
    try {
      const data = await apiFetch(`/api/faculty/exams/${exam.exam_id}/questions`);
      setQuestions(data.questions || []);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [exam, showToast]);

  useEffect(() => {
    if (exam) {
      setForm(emptyQuestion());
      loadQuestions();
    }
  }, [exam, loadQuestions]);

  if (!exam) return null;

  const handleAddTestCase = () => {
    setForm((prev) => ({
      ...prev,
      testCases: [...prev.testCases, { input_data: '', expected_output: '', is_hidden: false }],
    }));
  };

  const handleUpdateTestCase = (idx, field, value) => {
    setForm((prev) => ({
      ...prev,
      testCases: prev.testCases.map((tc, i) => (i === idx ? { ...tc, [field]: value } : tc)),
    }));
  };

  const handleRemoveTestCase = (idx) => {
    setForm((prev) => ({
      ...prev,
      testCases: prev.testCases.filter((_, i) => i !== idx),
    }));
  };

  const handleEditQuestion = (q) => {
    setForm({
      editId: q.question_id,
      title: q.title || '',
      difficulty: q.difficulty || 'Medium',
      marks: q.marks,
      question_text: q.question_text || '',
      constraints: q.constraints || '',
      starter_code_c: q.starter_code_c || DEFAULT_C,
      starter_code_cpp: q.starter_code_cpp || DEFAULT_CPP,
      testCases:
        q.testCases && q.testCases.length > 0
          ? q.testCases.map((tc) => ({
              input_data: tc.input_data || '',
              expected_output: tc.expected_output || '',
              is_hidden: Boolean(tc.is_hidden),
            }))
          : [{ input_data: '', expected_output: '', is_hidden: false }],
    });
  };

  const handleDeleteQuestion = async (questionId) => {
    if (!window.confirm('Remove this coding problem from the assessment?')) return;
    try {
      await apiFetch(`/api/faculty/exams/${exam.exam_id}/questions/${questionId}`, {
        method: 'DELETE',
      });
      await loadQuestions();
      onUpdated();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.testCases.length === 0) {
      showToast('Please add at least one test case.', 'warning');
      return;
    }

    setSaving(true);
    const payload = {
      title: form.title.trim(),
      difficulty: form.difficulty,
      marks: Number(form.marks),
      question_type: 'coding',
      question_text: form.question_text.trim(),
      constraints: form.constraints.trim(),
      starter_code_c: form.starter_code_c,
      starter_code_cpp: form.starter_code_cpp,
      testCases: form.testCases,
    };

    try {
      if (form.editId) {
        await apiFetch(`/api/faculty/questions/${form.editId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Coding problem & test cases updated.', 'success');
      } else {
        await apiFetch(`/api/faculty/exams/${exam.exam_id}/questions`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Coding problem added with test cases.', 'success');
      }
      setForm(emptyQuestion());
      await loadQuestions();
      onUpdated();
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
      <div className="modal-dialog modal-xl modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header bg-light">
            <h5 className="modal-title fw-bold">
              Coding Problems &amp; Test Cases — {exam.exam_name}
            </h5>
            <button type="button" className="btn-close" onClick={onClose} />
          </div>
          <div className="modal-body">
            <form onSubmit={handleSubmit} className="border rounded p-3 bg-light mb-4">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="fw-bold mb-0 text-primary">
                  {form.editId
                    ? `Editing Problem #${form.editId}`
                    : 'Add New C/C++ Coding Problem'}
                </h6>
                {form.editId && (
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => setForm(emptyQuestion())}
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="row g-2 mb-2">
                <div className="col-md-6">
                  <label className="form-label small fw-semibold">Problem Title</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. Merge Two Sorted Arrays"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Difficulty</label>
                  <select
                    className="form-select form-select-sm"
                    value={form.difficulty}
                    onChange={(e) => setForm({ ...form, difficulty: e.target.value })}
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Marks</label>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    min={1}
                    value={form.marks}
                    onChange={(e) => setForm({ ...form, marks: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-8">
                  <label className="form-label small fw-semibold">
                    Problem Description (stdin / stdout specification)
                  </label>
                  <textarea
                    className="form-control form-control-sm"
                    rows={3}
                    placeholder="Describe input format, output format, and problem statement..."
                    value={form.question_text}
                    onChange={(e) => setForm({ ...form, question_text: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Constraints</label>
                  <textarea
                    className="form-control form-control-sm"
                    rows={3}
                    placeholder={'1 <= N <= 10^5\n-10^9 <= A[i] <= 10^9'}
                    value={form.constraints}
                    onChange={(e) => setForm({ ...form, constraints: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label small fw-semibold">Starter Code (C)</label>
                  <textarea
                    className="form-control form-control-sm font-monospace"
                    rows={3}
                    value={form.starter_code_c}
                    onChange={(e) => setForm({ ...form, starter_code_c: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label small fw-semibold">Starter Code (C++)</label>
                  <textarea
                    className="form-control form-control-sm font-monospace"
                    rows={3}
                    value={form.starter_code_cpp}
                    onChange={(e) => setForm({ ...form, starter_code_cpp: e.target.value })}
                  />
                </div>
              </div>

              <div className="border rounded bg-white p-3 mb-3">
                <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                  <div>
                    <span className="fw-bold small">Test Cases</span>
                    <span className="text-muted small ms-2">
                      Add sample and hidden test cases (hidden cases are evaluated without showing
                      input/output to students).
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm fw-semibold"
                    onClick={handleAddTestCase}
                  >
                    <i className="bi bi-plus-circle me-1" />
                    Add Test Case
                  </button>
                </div>

                <div className="d-grid gap-2">
                  {form.testCases.map((tc, idx) => (
                    <div className="border rounded p-2 bg-light" key={idx}>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <span className="small fw-bold">Test Case #{idx + 1}</span>
                        <div className="d-flex align-items-center gap-3">
                          <div className="form-check form-switch mb-0">
                            <input
                              className="form-check-input"
                              type="checkbox"
                              checked={tc.is_hidden}
                              onChange={(e) =>
                                handleUpdateTestCase(idx, 'is_hidden', e.target.checked)
                              }
                            />
                            <label className="form-check-label small fw-semibold">
                              Hidden Test Case
                            </label>
                          </div>
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm py-0 px-2"
                            onClick={() => handleRemoveTestCase(idx)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      <div className="row g-2">
                        <div className="col-md-6">
                          <textarea
                            className="form-control form-control-sm font-monospace"
                            rows={2}
                            placeholder="Input (stdin)"
                            value={tc.input_data}
                            onChange={(e) =>
                              handleUpdateTestCase(idx, 'input_data', e.target.value)
                            }
                          />
                        </div>
                        <div className="col-md-6">
                          <textarea
                            className="form-control form-control-sm font-monospace"
                            rows={2}
                            placeholder="Expected Output (stdout)"
                            value={tc.expected_output}
                            onChange={(e) =>
                              handleUpdateTestCase(idx, 'expected_output', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <button type="submit" className="btn btn-success btn-sm fw-semibold px-4" disabled={saving}>
                <i className="bi bi-save me-1" />
                {form.editId ? 'Update Problem & Test Cases' : 'Save Problem & Test Cases'}
              </button>
            </form>

            <h6 className="fw-bold mb-2">Problems in this Assessment</h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Problem</th>
                    <th>Difficulty</th>
                    <th>Marks</th>
                    <th>Test Cases</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {questions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">
                        No coding problems added yet.
                      </td>
                    </tr>
                  ) : (
                    questions.map((q, idx) => {
                      const tcs = q.testCases || [];
                      const hiddenCount = tcs.filter((t) => t.is_hidden).length;
                      const visibleCount = tcs.length - hiddenCount;
                      return (
                        <tr key={q.question_id}>
                          <td>{idx + 1}</td>
                          <td>
                            <div className="fw-semibold">{q.title || 'Coding Problem'}</div>
                            <div className="small text-muted">
                              {q.question_text.slice(0, 95)}
                              {q.question_text.length > 95 ? '...' : ''}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`badge ${
                                q.difficulty === 'Hard'
                                  ? 'bg-danger'
                                  : q.difficulty === 'Easy'
                                  ? 'bg-success'
                                  : 'bg-warning text-dark'
                              }`}
                            >
                              {q.difficulty || 'Medium'}
                            </span>
                          </td>
                          <td>{q.marks}</td>
                          <td className="small">
                            <span className="badge bg-light text-dark border me-1">
                              {visibleCount} Visible
                            </span>
                            <span className="badge bg-dark">{hiddenCount} Hidden</span>
                          </td>
                          <td className="text-nowrap">
                            <button
                              className="btn btn-outline-primary btn-sm me-1"
                              onClick={() => handleEditQuestion(q)}
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-outline-danger btn-sm"
                              onClick={() => handleDeleteQuestion(q.question_id)}
                            >
                              Remove
                            </button>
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
      </div>
    </div>
  );
}
