import crypto from 'node:crypto';
import { getDb } from '../db/database.js';

const TOKEN_TTL_DAYS = 30;

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const actualBuf = crypto.scryptSync(String(password), salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function createSessionToken(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)'
  ).run(token, userId, expiresAt);
  return { token, expiresAt };
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

export function registerUser({ email, password, displayName }) {
  const db = getDb();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(displayName || '').trim() || cleanEmail.split('@')[0];

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    const err = new Error('An account with this email already exists');
    err.status = 409;
    throw err;
  }

  const userId = `usr_${crypto.randomUUID()}`;
  const passwordHash = hashPassword(password);

  db.prepare(
    'INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)'
  ).run(userId, cleanEmail, cleanName, passwordHash);

  // Seed default companion conversation & display name memory for the new cloud account
  const defaultConvId = `default-${userId}`;
  db.prepare('INSERT OR IGNORE INTO conversations (id, user_id, title) VALUES (?, ?, ?)').run(
    defaultConvId,
    userId,
    'First Chat'
  );
  if (cleanName && cleanName.length >= 2 && cleanName.length <= 30) {
    db.prepare(
      `INSERT OR IGNORE INTO memories (user_id, category, memory_key, memory_value, importance)
       VALUES (?, 'profile', 'user_name', ?, 10)`
    ).run(userId, cleanName);
  }

  const user = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
  const session = createSessionToken(db, userId);
  return { user, token: session.token, expiresAt: session.expiresAt };
}

export function loginUser({ email, password }) {
  const db = getDb();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);

  if (!row || !verifyPassword(password, row.password_hash)) {
    const err = new Error('Invalid email or password');
    err.status = 401;
    throw err;
  }

  const session = createSessionToken(db, row.id);
  return { user: sanitizeUser(row), token: session.token, expiresAt: session.expiresAt };
}

export function getUserByToken(token) {
  if (!token || typeof token !== 'string') return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token.trim());

  if (!row) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token.trim());
    return null;
  }
  return sanitizeUser(row);
}

export function logoutSession(token) {
  if (!token || typeof token !== 'string') return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token.trim());
}
