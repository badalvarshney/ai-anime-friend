import { getDb } from '../db/database.js';

const HINGLISH_MARKERS = [
  'kya', 'kaise', 'kaisi', 'kaisa', 'aap', 'tum', 'mujhe', 'mera', 'meri', 'haan',
  'nahi', 'acha', 'accha', 'theek', 'thik', 'bahut', 'yaar', 'bhai', 'dost',
  'kar', 'karo', 'raha', 'rahi', 'hain', 'hai', 'hoon', 'hun', 'batao', 'bolo',
  'pyaar', 'shukriya', 'dhanyawad', 'namaste', 'samajh', 'sun', 'dekho',
  'aaj', 'kal', 'din', 'raat', 'subah', 'shaam', 'aur', 'dono', 'mein',
  'baat', 'kuch', 'abhi', 'kaafi', 'sach', 'bilkul', 'mast', 'badiya', 'badhiya',
];

export function detectLanguage(text) {
  if (!text) return 'en';
  // Check Devanagari Unicode block
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi';
  }
  const tokens = text.toLowerCase().split(/[^a-zA-Z]+/).filter(Boolean);
  let matches = 0;
  for (const token of tokens) {
    if (HINGLISH_MARKERS.includes(token)) {
      matches += 1;
    }
  }
  if (matches >= 2 || (tokens.length <= 4 && matches >= 1)) {
    return 'hinglish';
  }
  return 'en';
}

export function listMemories(userId = 'guest') {
  const db = getDb();
  return db
    .prepare(
      'SELECT id, category, memory_key, memory_value, importance, source_message, created_at, updated_at FROM memories WHERE user_id = ? ORDER BY importance DESC, updated_at DESC'
    )
    .all(userId);
}

export function upsertMemory({
  category = 'fact',
  key,
  value,
  importance = 5,
  sourceMessage = null,
  userId = 'guest',
}) {
  const db = getDb();
  const cleanKey = String(key).trim().slice(0, 100);
  const cleanValue = String(value).trim().slice(0, 500);
  if (!cleanKey || !cleanValue) return null;

  db.prepare(`
    INSERT INTO memories (user_id, category, memory_key, memory_value, importance, source_message, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, category, memory_key) DO UPDATE SET
      memory_value = excluded.memory_value,
      importance = MAX(memories.importance, excluded.importance),
      source_message = COALESCE(excluded.source_message, memories.source_message),
      updated_at = datetime('now')
  `).run(userId, category, cleanKey, cleanValue, Math.min(10, Math.max(1, importance)), sourceMessage);

  return db
    .prepare('SELECT * FROM memories WHERE user_id = ? AND category = ? AND memory_key = ?')
    .get(userId, category, cleanKey);
}

export function deleteMemoryById(id, userId = 'guest') {
  const db = getDb();
  const result = db
    .prepare('DELETE FROM memories WHERE id = ? AND user_id = ?')
    .run(Number(id), userId);
  return result.changes > 0;
}

export function clearAllMemories(userId = 'guest') {
  const db = getDb();
  db.prepare('DELETE FROM memories WHERE user_id = ?').run(userId);
}

const NAME_STOPWORDS = new Set([
  'matlab', 'mtlb', 'yaad', 'yad', 'kya', 'hai', 'hain', 'ho', 'hun', 'hoon', 'h',
  'batao', 'bata', 'btana', 'batana', 'bataiye', 'nahi', 'nhi', 'haan', 'han', 'ha',
  'hello', 'hi', 'hey', 'please', 'pls', 'sir', 'bro', 'name', 'naam', 'real', 'fake',
  'ye', 'yeh', 'woh', 'bo', 'vo', 'wo', 'mera', 'meri', 'tera', 'meri', 'aapka', 'tumhara',
  'kuch', 'kyon', 'kyo', 'kyu', 'kaise', 'kaisa', 'kaun', 'kon', 'kahan', 'abh', 'abhi',
  'तुम', 'आप', 'क्या', 'याद', 'मतलब', 'बताओ', 'बता', 'बताइए', 'नहीं', 'हाँ', 'है', 'हूँ',
  'यह', 'ये', 'वो', 'नाम', 'मेरा', 'क्यों', 'कैसे', 'कौन',
]);

export function isValidUserName(candidate) {
  const cleaned = String(candidate || '').trim().replace(/[.,!?।]+$/g, '');
  if (cleaned.length < 2 || cleaned.length > 30) return false;
  if (/^\d+$/.test(cleaned)) return false;
  if (NAME_STOPWORDS.has(cleaned.toLowerCase())) return false;
  return true;
}

/**
 * Removes accidentally stored filler words (like "matlab", "yaad") from name memories.
 */
export function sanitizeStoredNameMemories() {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, memory_value FROM memories WHERE memory_key IN ('user_name', 'name', 'real_name', 'nickname')"
    )
    .all();
  const del = db.prepare('DELETE FROM memories WHERE id = ?');
  for (const row of rows) {
    if (!isValidUserName(row.memory_value)) {
      del.run(row.id);
    }
  }
}

/**
 * Extracts explicit user preferences, name, language, and personal facts
 * from conversational messages in English, Hindi, or Hinglish.
 */
export function extractAndStoreMemories(userText, enabled = true, userId = 'guest') {
  if (!enabled || !userText) return [];
  const extracted = [];
  const detectedLang = detectLanguage(userText);

  const langLabel =
    detectedLang === 'hi'
      ? 'Hindi (Devanagari)'
      : detectedLang === 'hinglish'
      ? 'Hinglish (Hindi + English)'
      : 'English';

  extracted.push(
    upsertMemory({
      category: 'preference',
      key: 'preferred_language',
      value: langLabel,
      importance: 9,
      sourceMessage: userText.slice(0, 200),
      userId,
    })
  );

  // Explicit user_name extraction (English, Hinglish, and Hindi Devanagari) with stopword guard
  const namePatterns = [
    /(?:my name is|i am called|call me|mera naam|mera name)\s+([A-Za-z\u0900-\u097F]{2,30})/i,
    /(?:मेरा नाम|मुझे)\s+([\u0900-\u097FA-Za-z]{2,30})(?=\s+(?:है|हैं|बोलो|बुलाना|बोलिए|कहना|कहो)(?:\s|[.,!?।]|$)|\s*[.,!?।]|$)/,
  ];
  for (const nameRegex of namePatterns) {
    const match = userText.match(nameRegex);
    if (match && match[1]) {
      const candidate = match[1].trim().replace(/[.,!?।]+$/, '');
      if (isValidUserName(candidate)) {
        extracted.push(
          upsertMemory({
            category: 'profile',
            key: 'user_name',
            value: candidate,
            importance: 10,
            sourceMessage: userText.slice(0, 200),
            userId,
          })
        );
        break;
      }
    }
  }

  const patterns = [
    {
      regex: /(?:i live in|i am from|main .*? se hoon|main .*? mein rehta hoon|i stay in)\s+([A-Za-z\u0900-\u097F\s]{2,40})/i,
      category: 'profile',
      key: 'location',
      importance: 7,
    },
    {
      regex: /(?:i love|i really like|my favorite .*? is|mujhe .*? pasand hai)\s+([^.!?\n]{2,80})/i,
      category: 'preference',
      key: `likes_${Date.now().toString(36).slice(-4)}`,
      importance: 6,
    },
    {
      regex: /(?:i work as|i am a|i'm a|i study|main .*? karta hoon|main .*? padh raha hoon)\s+([^.!?\n]{2,80})/i,
      category: 'profile',
      key: 'occupation_or_study',
      importance: 7,
    },
    {
      regex: /(?:remember that|yaad rakhna)\s+([^.!?\n]{3,160})/i,
      category: 'note',
      key: `note_${Date.now().toString(36).slice(-4)}`,
      importance: 8,
    },
  ];

  for (const rule of patterns) {
    const match = userText.match(rule.regex);
    if (match && match[1]) {
      const cleaned = match[1].trim().replace(/[.,!?]+$/, '');
      if (cleaned.length >= 2) {
        const slug = cleaned
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 24) || 'item';
        const resolvedKey =
          rule.key.startsWith('likes_')
            ? `likes_${slug}`
            : rule.key.startsWith('note_')
            ? `note_${slug}`
            : rule.key;
        extracted.push(
          upsertMemory({
            category: rule.category,
            key: resolvedKey,
            value: cleaned,
            importance: rule.importance,
            sourceMessage: userText.slice(0, 200),
            userId,
          })
        );
      }
    }
  }

  return extracted.filter(Boolean);
}

/**
 * Retrieves top relevant memories for a query + core high-importance profile memories.
 */
export function retrieveRelevantMemories(queryText = '', limit = 8, userId = 'guest') {
  const all = listMemories(userId);
  if (all.length === 0) return [];

  const queryTokens = new Set(
    String(queryText)
      .toLowerCase()
      .split(/[\s,.;:!?]+/)
      .filter((t) => t.length >= 3)
  );

  const scored = all.map((mem) => {
    let score = mem.importance;
    const hay = `${mem.category} ${mem.memory_key} ${mem.memory_value}`.toLowerCase();
    for (const token of queryTokens) {
      if (hay.includes(token)) {
        score += 4;
      }
    }
    if (mem.memory_key === 'user_name') {
      score += 15;
    } else if (mem.category === 'profile' || mem.memory_key === 'preferred_language') {
      score += 3;
    }
    return { ...mem, _score: score };
  });

  scored.sort((a, b) => b._score - a._score);
  return scored.slice(0, limit).map(({ _score, ...rest }) => rest);
}
