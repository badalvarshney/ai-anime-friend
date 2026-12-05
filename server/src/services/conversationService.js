import { getDb } from '../db/database.js';
import { randomUUID } from 'node:crypto';

export function resolveConversationId(conversationId = 'default', userId = 'guest') {
  if (conversationId === 'default' && userId && userId !== 'guest') {
    return `default-${userId}`;
  }
  return conversationId;
}

export function listConversations(userId = 'guest') {
  const db = getDb();
  return db
    .prepare(`
      SELECT c.id, c.title, c.created_at, c.updated_at,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
        (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message
      FROM conversations c
      WHERE c.user_id = ?
      ORDER BY c.updated_at DESC
    `)
    .all(userId);
}

export function getConversation(conversationId, userId = 'guest') {
  const db = getDb();
  const targetId = resolveConversationId(conversationId, userId);
  const conv = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(targetId, userId);
  if (!conv) return null;
  const messages = db
    .prepare(
      'SELECT id, conversation_id, role, content, emotion, language, created_at FROM messages WHERE conversation_id = ? ORDER BY id ASC'
    )
    .all(targetId);
  return { ...conv, messages };
}

export function createConversation(title = 'New Chat', userId = 'guest') {
  const db = getDb();
  const id = randomUUID();
  db.prepare('INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)').run(id, userId, title);
  return getConversation(id, userId);
}

export function ensureConversation(conversationId = 'default', userId = 'guest') {
  const db = getDb();
  const targetId = resolveConversationId(conversationId, userId);
  let conv = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(targetId, userId);
  if (!conv) {
    // Avoid colliding if a foreign conversation ID was passed
    const collision = db.prepare('SELECT id FROM conversations WHERE id = ?').get(targetId);
    const finalId = collision ? `conv-${userId}-${randomUUID().slice(0, 8)}` : targetId;
    db.prepare('INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)').run(
      finalId,
      userId,
      'Chat with Maya'
    );
    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(finalId);
  }
  return conv;
}

export function appendMessage({
  conversationId,
  role,
  content,
  emotion = 'neutral',
  language = 'en',
  userId = 'guest',
}) {
  const db = getDb();
  const conv = ensureConversation(conversationId, userId);
  const targetId = conv.id;
  const info = db
    .prepare(
      'INSERT INTO messages (conversation_id, role, content, emotion, language) VALUES (?, ?, ?, ?, ?)'
    )
    .run(targetId, role, content, emotion, language);

  db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(targetId);

  // Auto-title conversation from the first user message
  if (role === 'user') {
    const count = db
      .prepare("SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ? AND role = 'user'")
      .get(targetId).count;
    if (count === 1) {
      const snippet = content.trim().slice(0, 42) + (content.trim().length > 42 ? '…' : '');
      db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(snippet, targetId);
    }
  }

  return db
    .prepare('SELECT id, conversation_id, role, content, emotion, language, created_at FROM messages WHERE id = ?')
    .get(info.lastInsertRowid);
}

export function getRecentMessages(conversationId, limit = 16, userId = 'guest') {
  const db = getDb();
  const targetId = resolveConversationId(conversationId, userId);
  const rows = db
    .prepare(
      `SELECT m.role, m.content, m.emotion, m.language, m.created_at
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.conversation_id = ? AND c.user_id = ?
       ORDER BY m.id DESC LIMIT ?`
    )
    .all(targetId, userId, limit);
  return rows.reverse();
}

export function searchPastMessages(query, excludeConversationId, limit = 4, userId = 'guest') {
  const db = getDb();
  const targetExcludeId = resolveConversationId(excludeConversationId, userId);
  const words = String(query)
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 3);
  if (words.length === 0) return [];

  const likes = words.map(() => 'LOWER(m.content) LIKE ?').join(' OR ');
  const params = words.map((w) => `%${w}%`);
  return db
    .prepare(
      `SELECT m.role, m.content, m.created_at
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE c.user_id = ? AND m.conversation_id != ? AND (${likes})
       ORDER BY m.id DESC LIMIT ?`
    )
    .all(userId, targetExcludeId, ...params, limit);
}

export function deleteConversation(conversationId, userId = 'guest') {
  const db = getDb();
  const targetId = resolveConversationId(conversationId, userId);
  const info = db
    .prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?')
    .run(targetId, userId);
  if (conversationId === 'default' || targetId === `default-${userId}`) {
    ensureConversation('default', userId);
  }
  return info.changes > 0;
}

export function clearAllConversations(userId = 'guest') {
  const db = getDb();
  db.prepare(
    'DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id = ?)'
  ).run(userId);
  db.prepare('DELETE FROM conversations WHERE user_id = ?').run(userId);
  ensureConversation('default', userId);
}
