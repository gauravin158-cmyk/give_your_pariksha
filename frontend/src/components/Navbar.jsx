import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar({
  icon = 'bi-mortarboard-fill',
  brandTo = '/',
  badgeText,
  badgeClass = 'bg-light text-primary',
  userMeta,
  extraActions,
  fluid = true,
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <nav className="navbar navbar-expand-lg navbar-dark navbar-pariksha px-3 py-2">
      <div className={fluid ? 'container-fluid' : 'container'}>
        <Link className="navbar-brand fw-bold d-flex align-items-center gap-2" to={brandTo}>
          <i className={`bi ${icon}`} />
          <span>PARIKSHA</span>
          {badgeText && (
            <span className={`badge ${badgeClass} ms-1`} style={{ fontSize: '0.7rem' }}>
              {badgeText}
            </span>
          )}
        </Link>

        <div className="d-flex align-items-center gap-3 text-white">
          {user && (
            <div className="text-end d-none d-sm-block">
              <div className="fw-semibold small">{user.name}</div>
              {userMeta && (
                <div className="opacity-75" style={{ fontSize: '0.75rem' }}>
                  {userMeta}
                </div>
              )}
            </div>
          )}
          {extraActions}
          {user && (
            <button
              className="btn btn-light btn-sm fw-semibold"
              type="button"
              onClick={handleLogout}
            >
              <i className="bi bi-box-arrow-right me-1" />
              Logout
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}
