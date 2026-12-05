export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function requireNonEmptyString(value, fieldName, maxLength = 4000) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, `${fieldName} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new HttpError(400, `${fieldName} exceeds maximum length of ${maxLength}`);
  }
  return trimmed;
}

export function optionalString(value, maxLength = 500) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Expected string value');
  }
  return value.trim().slice(0, maxLength);
}
