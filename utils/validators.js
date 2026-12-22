const ALLOWED_PASSWORD_REGEX = /^[A-Za-z0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]{8}$/;

function validatePassword(password) {
  const pwd = String(password ?? '');
  if (pwd.length !== 8) {
    return 'Password must be exactly 8 characters long.';
  }
  if (!ALLOWED_PASSWORD_REGEX.test(pwd)) {
    return 'Password may contain only alphanumeric (A-Z, a-z, 0-9) and special characters (no spaces).';
  }
  const hasAlpha = /[A-Za-z]/.test(pwd);
  const hasDigit = /[0-9]/.test(pwd);
  const hasSpecial = /[^A-Za-z0-9]/.test(pwd);
  if (!hasAlpha || !hasDigit || !hasSpecial) {
    return 'Password must include letters, numbers, and at least one special character (exactly 8 characters).';
  }
  return null;
}

function validateAssessmentSchedule({ duration, maximum_marks, start_time, end_time }) {
  if (duration !== undefined && duration !== null) {
    const dur = Number(duration);
    if (!Number.isFinite(dur) || dur <= 0 || dur > 180) {
      return 'Maximum assessment duration is 3 hours (180 minutes).';
    }
  }
  if (maximum_marks !== undefined && maximum_marks !== null) {
    const maxM = Number(maximum_marks);
    if (!Number.isFinite(maxM) || maxM <= 0 || maxM > 100) {
      return 'Maximum marks for an assessment must be between 1 and 100.';
    }
  }
  if (start_time && end_time) {
    const startMs = new Date(start_time).getTime();
    const endMs = new Date(end_time).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      return 'Invalid start or end time.';
    }
    if (endMs <= startMs) {
      return 'End time must be after start time.';
    }
    if (endMs - startMs > 180 * 60 * 1000) {
      return 'Assessment cannot be conducted for more than 3 hours (180 minutes).';
    }
  }
  return null;
}

module.exports = {
  validatePassword,
  validateAssessmentSchedule,
};
