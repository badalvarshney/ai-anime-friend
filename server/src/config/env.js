import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(__dirname, '../..');
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');

const rootEnvPath = path.join(PROJECT_ROOT, '.env');
const serverEnvPath = path.join(SERVER_ROOT, '.env');

if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath, override: true });
}

export function getConfig() {
  return {
    port: Number(process.env.PORT || 5000),
    nodeEnv: process.env.NODE_ENV || 'development',
    clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    sqliteDbPath: process.env.SQLITE_DB_PATH
      ? path.resolve(SERVER_ROOT, process.env.SQLITE_DB_PATH)
      : path.join(SERVER_ROOT, 'data', 'anime_friend.db'),
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    geminiTtsModel: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts',
    geminiVoiceName: process.env.GEMINI_VOICE_NAME || 'Aoede',
    defaultCompanionName: process.env.DEFAULT_COMPANION_NAME || 'Maya',
    defaultLanguage: process.env.DEFAULT_LANGUAGE || 'auto',
  };
}

export function maskSecret(secret) {
  if (!secret || typeof secret !== 'string') return '';
  const trimmed = secret.trim();
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

/**
 * Updates Gemini config or API key in process.env and persists it to the
 * local gitignored .env file so keys never leave the backend.
 */
export function updateEnvSecret(keyName, value) {
  const allowedKeys = new Set([
    'GEMINI_API_KEY',
    'GEMINI_MODEL',
  ]);
  if (!allowedKeys.has(keyName)) {
    throw new Error(`Unsupported environment key: ${keyName}`);
  }

  const sanitized = String(value ?? '').replace(/[\r\n]/g, '').trim();
  process.env[keyName] = sanitized;

  const targetEnv = fs.existsSync(serverEnvPath) ? serverEnvPath : rootEnvPath;
  let content = fs.existsSync(targetEnv) ? fs.readFileSync(targetEnv, 'utf8') : '';
  const lineRegex = new RegExp(`^${keyName}=.*$`, 'm');
  const newLine = `${keyName}=${sanitized}`;

  if (lineRegex.test(content)) {
    content = content.replace(lineRegex, newLine);
  } else {
    content = content.length > 0 && !content.endsWith('\n')
      ? `${content}\n${newLine}\n`
      : `${content}${newLine}\n`;
  }
  fs.writeFileSync(targetEnv, content, 'utf8');
}
