import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { formatLockoutCountdown } from '../utils/api';

const DEMO_ACCOUNTS = [
  {
    label: 'Student',
    id: 'aarav@pariksha.edu',
    pass: 'Student@123',
    badge: 'CSE-A',
    btnClass: 'btn-outline-primary',
    badgeClass: 'bg-primary',
  },
  {
    label: 'Faculty',
    id: 'ananya.sharma@pariksha.edu',
    pass: 'Faculty@123',
    badge: 'FAC001',
    btnClass: 'btn-outline-success',
    badgeClass: 'bg-success',
  },
  {
    label: 'Administrator',
    id: 'admin@pariksha.edu',
    pass: 'Admin@123',
    badge: 'ADM001',
    btnClass: 'btn-outline-dark',
    badgeClass: 'bg-dark',
  },
  {
    label: 'Locked Account Demo',
    id: 'varun@pariksha.edu',
    pass: 'Student@123',
    badge: '24h Lock',
    btnClass: 'btn-outline-danger',
    badgeClass: 'bg-danger',
  },
];

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [lockoutSecs, setLockoutSecs] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (lockoutSecs <= 0) return undefined;
    const timer = setInterval(() => {
      setLockoutSecs((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSecs]);

  if (!loading && user) {
    return <Navigate to={`/${user.role_name.toLowerCase()}`} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLockoutSecs(0);

    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setError('Please enter both Email/SRN and password.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await login(cleanId, password);
      navigate(data.redirectTo || `/${data.user.role_name.toLowerCase()}`, { replace: true });
    } catch (err) {
      if (err.status === 423 && err.data?.locked) {
        setLockoutSecs(Math.max(0, Number(err.data.remainingSeconds) || 0));
      } else {
        setError(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-vh-100 d-flex flex-column">
      <nav className="navbar navbar-dark navbar-pariksha px-3 py-2">
        <div className="container">
          <Link className="navbar-brand fw-bold d-flex align-items-center gap-2" to="/">
            <i className="bi bi-mortarboard-fill" />
            <span>PARIKSHA</span>
            <span className="badge bg-light text-primary fw-semibold ms-1" style={{ fontSize: '0.7rem' }}>
              Exam Portal
            </span>
          </Link>
          <div className="d-flex gap-2">
            <Link to="/register" className="btn btn-outline-light btn-sm">
              Student Registration
            </Link>
          </div>
        </div>
      </nav>

      <main className="container my-auto py-4">
        <div className="row justify-content-center align-items-center g-4">
          <div className="col-lg-5">
            <div className="card card-panel shadow-sm p-4">
              <div className="mb-3">
                <h1 className="h4 fw-bold mb-1">Sign in to Pariksha</h1>
                <p className="text-muted small mb-0">Enter your registered Email or SRN and password.</p>
              </div>

              {lockoutSecs > 0 && (
                <div className="lockout-box p-3 mb-3" role="alert">
                  <div className="d-flex align-items-center gap-2 text-danger fw-bold mb-1">
                    <i className="bi bi-shield-lock-fill fs-5" />
                    <span>Account Locked</span>
                  </div>
                  <div className="small text-dark">
                    Too many failed login attempts for this account.
                    <br />
                    <strong>
                      Try again in:{' '}
                      <span className="text-danger">{formatLockoutCountdown(lockoutSecs)}</span>
                    </strong>
                  </div>
                </div>
              )}

              {error && (
                <div className="alert alert-danger py-2 small" role="alert">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate>
                <div className="mb-3">
                  <label htmlFor="identifier" className="form-label fw-semibold small">
                    Email or SRN / ID
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="identifier"
                    placeholder="e.g. aarav@pariksha.edu or PES1UG24CS001"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    autoComplete="username"
                  />
                </div>
                <div className="mb-3">
                  <label htmlFor="password" className="form-label fw-semibold small">
                    Password
                  </label>
                  <input
                    type="password"
                    className="form-control"
                    id="password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary w-100 fw-semibold py-2"
                  disabled={submitting}
                >
                  <i className="bi bi-box-arrow-in-right me-1" />
                  {submitting ? 'Signing in...' : 'Log In'}
                </button>
              </form>

              <hr className="my-3" />
              <div className="text-center small text-muted">
                New student?{' '}
                <Link to="/register" className="fw-semibold text-decoration-none">
                  Register an account
                </Link>
              </div>
            </div>
          </div>

          <div className="col-lg-5">
            <div className="card card-panel p-4">
              <h2 className="h6 fw-bold text-primary mb-2">
                <i className="bi bi-info-circle-fill me-1" /> Security &amp; Demo Accounts
              </h2>
              <p className="small text-muted mb-3">
                Pariksha protects accounts with hashed passwords, role-based access control, and
                per-account 24-hour lockout after 4 consecutive failed attempts.
              </p>

              <div className="d-grid gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    className={`btn ${acc.btnClass} text-start demo-cred-btn`}
                    onClick={() => {
                      setIdentifier(acc.id);
                      setPassword(acc.pass);
                    }}
                  >
                    <strong>{acc.label}:</strong> {acc.id} / {acc.pass}
                    <span className={`badge ${acc.badgeClass} float-end`}>{acc.badge}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
