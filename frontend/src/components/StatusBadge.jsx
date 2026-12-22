import React from 'react';

const BADGE_MAP = {
  active: 'bg-success',
  scheduled: 'bg-primary',
  completed: 'bg-secondary',
  draft: 'bg-light text-dark border',
  cancelled: 'bg-dark',
  in_progress: 'bg-info text-dark',
  submitted: 'bg-primary',
  auto_submitted: 'bg-warning text-dark',
  evaluated: 'bg-success',
  terminated: 'bg-danger',
  pass: 'bg-success',
  fail: 'bg-danger',
  pending: 'bg-warning text-dark',
  published: 'bg-success',
  Present: 'bg-success',
  Absent: 'bg-danger',
  locked: 'bg-danger',
  inactive: 'bg-secondary',
  success: 'bg-success',
  failed: 'bg-danger',
  locked_blocked: 'bg-warning text-dark',
};

export default function StatusBadge({ status }) {
  const cls = BADGE_MAP[status] || 'bg-secondary';
  return <span className={`badge ${cls}`}>{status}</span>;
}
