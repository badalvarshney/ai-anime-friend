import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase, closeDatabase } from '../src/db/database.js';
import { createApp } from '../src/index.js';

let server;
let baseUrl;

test.before(async () => {
  process.env.AI_PROVIDER = 'local';
  process.env.GEMINI_API_KEY = '';
  initDatabase(':memory:');
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDatabase();
});

test('GET /api/health returns ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'ok');
});

test('POST /api/chat supports English, Hindi, Hinglish and remembers preferences', async () => {
  // English turn with name
  const res1 = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversationId: 'default',
      message: 'Hi! My name is Aarav and I love anime music.',
    }),
  });
  assert.equal(res1.status, 200);
  const data1 = await res1.json();
  assert.ok(data1.assistantMessage.content.length > 0);
  assert.ok(['happy', 'playful', 'neutral', 'thinking', 'surprised', 'sad'].includes(data1.emotion));

  // Hindi turn
  const res2 = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversationId: 'default',
      message: 'नमस्ते, आज मैं थोड़ा उदास हूँ।',
    }),
  });
  assert.equal(res2.status, 200);
  const data2 = await res2.json();
  assert.equal(data2.language, 'hi');

  // Hinglish turn
  const res3 = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversationId: 'default',
      message: 'Kya baat hai yaar, bahut mast laga!',
    }),
  });
  assert.equal(res3.status, 200);
  const data3 = await res3.json();
  assert.equal(data3.language, 'hinglish');

  // Verify memories persisted
  const memRes = await fetch(`${baseUrl}/api/memories`);
  assert.equal(memRes.status, 200);
  const memData = await memRes.json();
  assert.ok(memData.memories.some((m) => m.memory_key === 'user_name' && m.memory_value === 'Aarav'));
});

test('GET /api/settings never leaks raw secret keys', async () => {
  const res = await fetch(`${baseUrl}/api/settings`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.settings.aiProvider, 'gemini');
  assert.equal(typeof data.settings.apiKeyStatus.geminiConfigured, 'boolean');
  assert.equal(data.settings.geminiApiKey, undefined);
});

test('POST /api/chat validates empty message', async () => {
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' }),
  });
  assert.equal(res.status, 400);
});

test('GET /api/speech/voices returns single unified Gemini voice', async () => {
  const res = await fetch(`${baseUrl}/api/speech/voices`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.voices) && data.voices.length === 1);
  assert.equal(data.voices[0].id, 'Aoede');
});

test('POST /api/speech/visemes generates lip-sync cues', async () => {
  const res = await fetch(`${baseUrl}/api/speech/visemes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Hello Aarav!', rate: 1.0 }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.cues) && data.cues.length > 0);
});

test('POST /api/speech/stt validates missing audio', async () => {
  const res = await fetch(`${baseUrl}/api/speech/stt`, { method: 'POST' });
  assert.equal(res.status, 400);
});

test('POST /api/call/voice-turn validates missing audio', async () => {
  const res = await fetch(`${baseUrl}/api/call/voice-turn`, { method: 'POST' });
  assert.equal(res.status, 400);
});

test('POST /api/call/greet returns natural greeting for active companion', async () => {
  const res = await fetch(`${baseUrl}/api/call/greet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId: 'default', language: 'hinglish' }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.assistantMessage.content.length > 0);
  assert.equal(data.emotion, 'happy');
});

test('GET /api/characters returns high-quality 2D anime characters', async () => {
  const res = await fetch(`${baseUrl}/api/characters`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.characters.length >= 2);
  assert.ok(data.characters.every((c) => c.type === '2d' && /\.(png|jpg|webp)$/i.test(c.imageUrl)));
});

test('Name extraction ignores Hinglish filler words like "matlab" and preserves real name', async () => {
  await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId: 'default', message: 'मेरा नाम क्लाउड है।' }),
  });

  await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversationId: 'default',
      message: 'aap mera naam matlab yaad rakhe ho kya',
    }),
  });

  const memRes = await fetch(`${baseUrl}/api/memories`);
  assert.equal(memRes.status, 200);
  const memData = await memRes.json();
  const userNameMem = memData.memories.find((m) => m.memory_key === 'user_name');
  assert.equal(userNameMem?.memory_value, 'क्लाउड');
});

test('Auth register/login isolates and syncs user cloud history and memories across sessions', async () => {
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@example.com',
      password: 'password123',
      displayName: 'Alice',
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.ok(regData.token);
  assert.equal(regData.user.email, 'alice@example.com');

  await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regData.token}`,
    },
    body: JSON.stringify({ conversationId: 'default', message: 'Remember my favorite color is violet.' }),
  });

  // Simulate logging in on a second device (e.g. Desktop app after Web)
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', password: 'password123' }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = await loginRes.json();
  assert.ok(loginData.token);

  const convsRes = await fetch(`${baseUrl}/api/conversations`, {
    headers: { Authorization: `Bearer ${loginData.token}` },
  });
  const convsData = await convsRes.json();
  assert.ok(convsData.conversations.some((c) => c.message_count >= 2));

  const aliceMems = await (
    await fetch(`${baseUrl}/api/memories`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    })
  ).json();
  assert.ok(aliceMems.memories.some((m) => /alice/i.test(m.memory_value)));

  // Different user sees isolated empty/default profile, never Alice's private data
  const bobRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'bob@example.com', password: 'password123', displayName: 'Bob' }),
  });
  const bobData = await bobRes.json();
  const bobMems = await (
    await fetch(`${baseUrl}/api/memories`, {
      headers: { Authorization: `Bearer ${bobData.token}` },
    })
  ).json();
  assert.ok(!bobMems.memories.some((m) => /violet/i.test(m.memory_value)));
});

test('GET /api/downloads returns centralized release manifest and blocks invalid URLs', async () => {
  process.env.RELEASE_WIN_URL = 'https://github.com/example/repo/releases/download/v1.0.0/Setup.exe';
  process.env.RELEASE_LINUX_DEB_URL = 'javascript:alert(1)';
  delete process.env.RELEASE_MAC_URL;

  const res = await fetch(`${baseUrl}/api/downloads`);
  assert.equal(res.status, 200);
  const manifest = await res.json();

  assert.equal(manifest.platforms.windows.installers[0].available, true);
  assert.equal(
    manifest.platforms.windows.installers[0].url,
    'https://github.com/example/repo/releases/download/v1.0.0/Setup.exe'
  );
  // Unsafe URLs and unset URLs both fall back cleanly to Coming Soon
  assert.equal(manifest.platforms.linux.installers[0].available, false);
  assert.equal(manifest.platforms.linux.installers[0].status, 'coming_soon');
  assert.equal(manifest.platforms.linux.installers[0].url, null);
  assert.equal(manifest.platforms.macos.installers[0].available, false);
  assert.equal(manifest.platforms.macos.installers[0].status, 'coming_soon');

  delete process.env.RELEASE_WIN_URL;
  delete process.env.RELEASE_LINUX_DEB_URL;
});
