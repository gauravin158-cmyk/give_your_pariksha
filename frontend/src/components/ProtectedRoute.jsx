import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-vh-100 d-flex align-items-center justify-content-center">
        <div className="text-muted small">
          <span className="spinner-border spinner-border-sm me-2" role="status" />
          Loading Pariksha...
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (role && user.role_name !== role) {
    return <Navigate to={`/${user.role_name.toLowerCase()}`} replace />;
  }

  return children;
}
