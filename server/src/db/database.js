import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getConfig } from '../config/env.js';

let dbInstance = null;

/**
 * Initializes SQLite database with WAL mode and schema tables.
 * Uses a repository-friendly wrapper so storage can later migrate to Postgres/etc.
 */
export function initDatabase(customPath) {
  if (dbInstance) return dbInstance;

  const config = getConfig();
  const dbPath = customPath || config.sqliteDbPath;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'guest',
      title TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      emotion TEXT NOT NULL DEFAULT 'neutral',
      language TEXT NOT NULL DEFAULT 'en',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conversation
      ON messages(conversation_id, id);

    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'guest',
      category TEXT NOT NULL DEFAULT 'fact',
      memory_key TEXT NOT NULL,
      memory_value TEXT NOT NULL,
      importance INTEGER NOT NULL DEFAULT 5,
      source_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, category, memory_key)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL CHECK (type IN ('2d', 'custom')),
      vrm_url TEXT,
      appearance_json TEXT NOT NULL DEFAULT '{}',
      personality_prompt TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing pre-auth local SQLite databases
  const convCols = db.prepare('PRAGMA table_info(conversations)').all();
  if (!convCols.some((c) => c.name === 'user_id')) {
    db.exec("ALTER TABLE conversations ADD COLUMN user_id TEXT NOT NULL DEFAULT 'guest';");
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at);');

  const memCols = db.prepare('PRAGMA table_info(memories)').all();
  if (!memCols.some((c) => c.name === 'user_id')) {
    db.exec(`
      ALTER TABLE memories RENAME TO memories_legacy;
      CREATE TABLE memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL DEFAULT 'guest',
        category TEXT NOT NULL DEFAULT 'fact',
        memory_key TEXT NOT NULL,
        memory_value TEXT NOT NULL,
        importance INTEGER NOT NULL DEFAULT 5,
        source_message TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, category, memory_key)
      );
      INSERT INTO memories (id, user_id, category, memory_key, memory_value, importance, source_message, created_at, updated_at)
      SELECT id, 'guest', category, memory_key, memory_value, importance, source_message, created_at, updated_at FROM memories_legacy;
      DROP TABLE memories_legacy;
    `);
  }

  // Migrate legacy characters table if its CHECK constraint did not allow '2d'
  const charTableDef = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'characters'")
    .get();
  if (charTableDef?.sql && !charTableDef.sql.includes("'2d'")) {
    db.exec(`
      ALTER TABLE characters RENAME TO characters_legacy;
      CREATE TABLE characters (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL CHECK (type IN ('2d', 'custom')),
        vrm_url TEXT,
        appearance_json TEXT NOT NULL DEFAULT '{}',
        personality_prompt TEXT NOT NULL DEFAULT '',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      DROP TABLE characters_legacy;
    `);
  }

  seedDefaults(db);
  dbInstance = db;
  return dbInstance;
}

export function getDb() {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function seedDefaults(db) {
  const defaultSettings = {
    aiProvider: 'gemini',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    language: 'auto',
    autoSpeak: 'true',
    continuousListening: 'true',
    memoryEnabled: 'true',
    theme: 'dark',
    activeCharacterId: 'maya-2d',
    companionName: process.env.DEFAULT_COMPANION_NAME || 'Maya',
  };

  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)
  `);
  for (const [key, value] of Object.entries(defaultSettings)) {
    insertSetting.run(key, String(value));
  }

  // Migrate legacy/slower default models to fastest active gemini-3.1-flash-lite
  db.prepare(
    "UPDATE settings SET value = 'gemini-3.1-flash-lite' WHERE key = 'geminiModel' AND value IN ('gemini-2.5-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite-preview', 'gemini-3.5-flash-lite')"
  ).run();

  // Force Gemini-only provider and clean up deprecated OpenAI / voice-customization settings
  db.prepare("UPDATE settings SET value = 'gemini' WHERE key = 'aiProvider'").run();
  db.prepare("UPDATE settings SET value = 'dark' WHERE key = 'theme'").run();
  db.prepare("UPDATE settings SET value = 'auto' WHERE key = 'language'").run();
  db.prepare(
    "DELETE FROM settings WHERE key IN ('openaiModel', 'ollamaModel', 'ttsProvider', 'voiceStyle', 'openaiTtsVoice', 'voiceName', 'speechRate', 'speechPitch')"
  ).run();

  // Remove accidental filler words (like "matlab", "yaad") from stored name memories
  db.prepare(
    "DELETE FROM memories WHERE memory_key IN ('user_name', 'name', 'real_name', 'nickname') AND LOWER(TRIM(memory_value)) IN ('matlab', 'mtlb', 'yaad', 'yad', 'kya', 'hai', 'hain', 'batao', 'bata', 'nahi', 'haan', 'naam', 'name', 'ye', 'yeh', 'मतलब', 'याद', 'क्या', 'बताओ')"
  ).run();

  // Remove legacy procedural/VRM default characters if present
  db.prepare(
    "DELETE FROM characters WHERE id IN ('aiko-default', 'sora-sky', 'sakura-blossom', 'aiko-vrm', 'hana-vrm', 'maya-vrm')"
  ).run();

  const insertCharacter = db.prepare(`
    INSERT INTO characters (id, name, description, type, vrm_url, appearance_json, personality_prompt, is_default)
    VALUES (?, ?, ?, '2d', ?, '{}', ?, 1)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      type = '2d',
      vrm_url = excluded.vrm_url,
      is_default = 1
  `);

  const maya2dExists = db.prepare("SELECT 1 FROM characters WHERE id = 'maya-2d'").get();

  insertCharacter.run(
    'maya-2d',
    'Maya',
    'Stylish anime companion with wavy jet-black hair, bright blue eyes, silver hoop earrings, and a light-blue denim jacket.',
    '/characters/maya_2d.png',
    'You are Maya, a warm, stylish, confident, and caring anime companion with a natural friendly vibe.'
  );

  insertCharacter.run(
    'aiko-2d',
    'Aiko',
    'Vibrant anime companion with midnight-violet hair, starry violet-blue eyes, and a dark modern jacket.',
    '/characters/aiko_2d.png',
    'You are Aiko, a warm, witty, supportive, and slightly playful anime companion.'
  );

  insertCharacter.run(
    'hana-2d',
    'Hana',
    'Graceful anime companion with chestnut hair, warm amber eyes, pink-gem earrings, and a white-and-pink draped top.',
    '/characters/hana_2d.png',
    'You are Hana, a gentle, affectionate, attentive, and charming anime companion with a warm graceful tone.'
  );

  insertCharacter.run(
    'sora-2d',
    'Sora',
    'Chill music-loving anime companion wearing a beige cap, black headphones, wavy brown hair, and an oversized cream sweatshirt.',
    '/characters/sora_2d.png',
    'You are Sora, a laid-back, music-loving, witty, and warm anime companion with a cozy late-night vibe.'
  );

  const activeSetting = db.prepare("SELECT value FROM settings WHERE key = 'activeCharacterId'").get();
  if (
    !maya2dExists ||
    !activeSetting ||
    ['aiko-default', 'sora-sky', 'sakura-blossom', 'aiko-vrm', 'hana-vrm', 'maya-vrm'].includes(
      activeSetting.value
    )
  ) {
    db.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('activeCharacterId', 'maya-2d', datetime('now')) ON CONFLICT(key) DO UPDATE SET value = 'maya-2d', updated_at = datetime('now')"
    ).run();
    db.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('companionName', 'Maya', datetime('now')) ON CONFLICT(key) DO UPDATE SET value = 'Maya', updated_at = datetime('now')"
    ).run();
  }

  const convCount = db.prepare('SELECT COUNT(*) AS count FROM conversations').get();
  if (convCount.count === 0) {
    db.prepare('INSERT INTO conversations (id, title) VALUES (?, ?)').run(
      'default',
      'First Chat with Aiko'
    );
  }
}
