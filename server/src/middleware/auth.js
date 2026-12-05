import { getUserByToken } from '../services/authService.js';

export function extractBearerToken(req) {
  const header = req.headers?.authorization || '';
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

/**
 * Resolves the authenticated cloud user if a valid Bearer token is provided;
 * otherwise safely scopes anonymous browser/desktop usage to the 'guest' profile.
 */
export function attachAuthUser(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (token) {
      const user = getUserByToken(token);
      if (user) {
        req.user = user;
        req.userId = user.id;
        req.authToken = token;
        return next();
      }
    }
  } catch {
    // Fall back safely to guest on malformed tokens
  }
  req.user = null;
  req.userId = 'guest';
  req.authToken = '';
  return next();
}
