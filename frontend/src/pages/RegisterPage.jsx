import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../utils/api';

const INITIAL_FORM = {
  name: '',
  email: '',
  srn: '',
  division: 'CSE-A',
  password: '',
};

export default function RegisterPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [alert, setAlert] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAlert(null);
    setSubmitting(true);

    try {
      const data = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          srn: form.srn.trim(),
          division: form.division,
          password: form.password,
        }),
      });
      setAlert({ type: 'success', message: data.message });
      setForm(INITIAL_FORM);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-vh-100 d-flex flex-column">
      <nav className="navbar navbar-dark navbar-pariksha px-3 py-2">
        <div className="container">
          <Link className="navbar-brand fw-bold d-flex align-items-center gap-2" to="/login">
            <i className="bi bi-mortarboard-fill" /> PARIKSHA
          </Link>
          <Link to="/login" className="btn btn-outline-light btn-sm">
            Back to Login
          </Link>
        </div>
      </nav>

      <main className="container my-auto py-4">
        <div className="row justify-content-center">
          <div className="col-md-6 col-lg-5">
            <div className="card card-panel shadow-sm p-4">
              <h1 className="h4 fw-bold mb-1">Student Registration</h1>
              <p className="text-muted small mb-3">
                Create your Pariksha student account to attend scheduled exams.
              </p>

              {alert && (
                <div className={`alert alert-${alert.type} py-2 small`} role="alert">
                  {alert.message}{' '}
                  {alert.type === 'success' && (
                    <Link to="/login" className="fw-bold">
                      Log in now &rarr;
                    </Link>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit}>
                <div className="mb-3">
                  <label htmlFor="name" className="form-label small fw-semibold">
                    Full Name
                  </label>
                  <input
                    type="text"
                    id="name"
                    className="form-control"
                    placeholder="e.g. Anjali Sharma"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div className="mb-3">
                  <label htmlFor="email" className="form-label small fw-semibold">
                    College Email
                  </label>
                  <input
                    type="email"
                    id="email"
                    className="form-control"
                    placeholder="anjali@pariksha.edu"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    required
                  />
                </div>
                <div className="row g-2 mb-3">
                  <div className="col-7">
                    <label htmlFor="srn" className="form-label small fw-semibold">
                      SRN / Student ID
                    </label>
                    <input
                      type="text"
                      id="srn"
                      className="form-control"
                      placeholder="PES1UG24CS099"
                      value={form.srn}
                      onChange={(e) => setForm({ ...form, srn: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-5">
                    <label htmlFor="division" className="form-label small fw-semibold">
                      Division
                    </label>
                    <select
                      id="division"
                      className="form-select"
                      value={form.division}
                      onChange={(e) => setForm({ ...form, division: e.target.value })}
                    >
                      <option value="CSE-A">CSE-A</option>
                      <option value="CSE-B">CSE-B</option>
                      <option value="ECE-A">ECE-A</option>
                    </select>
                  </div>
                </div>
                <div className="mb-3">
                  <label htmlFor="password" className="form-label small fw-semibold">
                    Password (min 6 chars)
                  </label>
                  <input
                    type="password"
                    id="password"
                    className="form-control"
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary w-100 fw-semibold"
                  disabled={submitting}
                >
                  {submitting ? 'Creating Account...' : 'Create Student Account'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
