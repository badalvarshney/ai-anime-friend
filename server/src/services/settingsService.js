import { getDb } from '../db/database.js';
import { getConfig, maskSecret, updateEnvSecret } from '../config/env.js';

const BOOLEAN_KEYS = new Set(['autoSpeak', 'continuousListening', 'memoryEnabled']);

export function getAllSettings(userId = 'guest') {
  const db = getDb();
  const baseRows = db.prepare('SELECT key, value FROM settings').all();
  const merged = {};

  for (const row of baseRows) {
    merged[row.key] = row.value;
  }

  if (userId && userId !== 'guest') {
    const userRows = db
      .prepare('SELECT key, value FROM user_settings WHERE user_id = ?')
      .all(userId);
    for (const row of userRows) {
      merged[row.key] = row.value;
    }
  }

  const result = {};
  for (const [k, v] of Object.entries(merged)) {
    result[k] = BOOLEAN_KEYS.has(k) ? v === 'true' : v;
  }

  const envConfig = getConfig();
  return {
    ...result,
    aiProvider: 'gemini',
    theme: 'dark',
    geminiModel: result.geminiModel || envConfig.geminiModel,
    // Never return secret API keys to the client; only status + masked hint
    apiKeyStatus: {
      geminiConfigured: Boolean(envConfig.geminiApiKey),
      geminiKeyMasked: maskSecret(envConfig.geminiApiKey),
    },
  };
}

export function updateSettings(updates, userId = 'guest') {
  const db = getDb();
  const allowedKeys = new Set([
    'geminiModel',
    'language',
    'autoSpeak',
    'continuousListening',
    'memoryEnabled',
    'activeCharacterId',
    'companionName',
  ]);

  const upsertGlobal = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);
  const upsertUser = db.prepare(`
    INSERT INTO user_settings (user_id, key, value, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);

  for (const [key, rawValue] of Object.entries(updates)) {
    if (!allowedKeys.has(key) || rawValue === undefined) continue;
    let valueStr = String(rawValue);
    if (BOOLEAN_KEYS.has(key)) {
      valueStr = rawValue === true || rawValue === 'true' ? 'true' : 'false';
    }

    if (userId && userId !== 'guest' && key !== 'geminiModel') {
      upsertUser.run(userId, key, valueStr);
    } else {
      upsertGlobal.run(key, valueStr);
      if (key === 'geminiModel') {
        updateEnvSecret('GEMINI_MODEL', valueStr);
      }
    }
  }

  return getAllSettings(userId);
}

export function saveProviderApiKey({ provider, apiKey }) {
  const normalized = (provider || 'gemini').toLowerCase();
  if (normalized !== 'gemini') {
    throw new Error('Only Gemini API key configuration is supported');
  }
  updateEnvSecret('GEMINI_API_KEY', apiKey);
  return getAllSettings();
}
