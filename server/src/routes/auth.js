import { Router } from 'express';
import { loginUser, logoutSession, registerUser } from '../services/authService.js';
import { extractBearerToken } from '../middleware/auth.js';
import { HttpError, optionalString, requireNonEmptyString } from '../middleware/validate.js';

const router = Router();

function validateEmail(raw) {
  const email = requireNonEmptyString(raw, 'email', 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address');
  }
  return email;
}

router.post('/register', (req, res, next) => {
  try {
    const email = validateEmail(req.body?.email);
    const password = requireNonEmptyString(req.body?.password, 'password', 200);
    if (password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters');
    }
    const displayName = optionalString(req.body?.displayName, 60) || '';
    const result = registerUser({ email, password, displayName });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/login', (req, res, next) => {
  try {
    const email = validateEmail(req.body?.email);
    const password = requireNonEmptyString(req.body?.password, 'password', 200);
    const result = loginUser({ email, password });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/me', (req, res) => {
  res.json({ user: req.user || null });
});

router.post('/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    logoutSession(token);
  }
  res.json({ loggedOut: true });
});

export default router;
