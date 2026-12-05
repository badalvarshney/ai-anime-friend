import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { getConfig } from '../config/env.js';
import { detectLanguage } from './memoryService.js';
import { getAllSettings } from './settingsService.js';

export const UNIFIED_VOICE = {
  id: 'Aoede',
  name: 'Gemini Natural Female Voices (Per-Character Sweet Voice)',
  lang: 'hi-IN / en-IN',
  gender: 'Female',
};

export const CHARACTER_VOICE_PROFILES = {
  'maya-2d': {
    id: 'maya-2d',
    geminiVoice: 'Aoede',
    geminiStyle:
      'Speak naturally in a warm, sweet, friendly young woman voice talking on a call with natural Hindi and English pronunciation',
    edgeVoice: 'hi-IN-SwaraNeural',
    edgeRate: 1.0,
    edgePitch: '+0Hz',
  },
  'aiko-2d': {
    id: 'aiko-2d',
    geminiVoice: 'Leda',
    geminiStyle:
      'Speak in a cute, sparkling, sweet, playful and joyful young anime girl voice with lively melodic Hindi and English intonation',
    edgeVoice: 'hi-IN-SwaraNeural',
    edgeRate: 1.04,
    edgePitch: '+16Hz',
  },
  'hana-2d': {
    id: 'hana-2d',
    geminiVoice: 'Despina',
    geminiStyle:
      'Speak in a very sweet, warm, melodious, affectionate young woman voice with charming natural Hindi and English pronunciation, soothing to listen to',
    edgeVoice: 'hi-IN-SwaraNeural',
    edgeRate: 0.98,
    edgePitch: '+4Hz',
  },
  'sora-2d': {
    id: 'sora-2d',
    geminiVoice: 'Zephyr',
    geminiStyle:
      'Speak in a light, airy, soft, sweet and gentle young woman voice with warm friendly Hindi and English pronunciation',
    edgeVoice: 'hi-IN-SwaraNeural',
    edgeRate: 1.01,
    edgePitch: '+10Hz',
  },
};

export function getCharacterVoiceProfile(characterId) {
  if (characterId && CHARACTER_VOICE_PROFILES[characterId]) {
    return CHARACTER_VOICE_PROFILES[characterId];
  }
  return CHARACTER_VOICE_PROFILES['maya-2d'];
}

function formatConversationalText(text) {
  return String(text || '')
    .replace(/[*_`~#]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/[&<>]/g, (ch) => (ch === '&' ? 'and' : ' '))
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Wraps raw 16-bit signed little-endian mono PCM bytes (24kHz) into a standard WAV buffer
 * so HTML5 <audio> and OfflineAudioContext decode it natively across all browsers.
 */
function pcm16ToWav(pcmBuffer, sampleRate = 24000, channels = 1) {
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20);  // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmBuffer]);
}

const ttsModelCooldownUntil = new Map();
let cachedWorkingTtsModel = '';

const ttsAudioCache = new Map();
const MAX_TTS_CACHE = 24;

function getCachedTts(cleanText) {
  const hit = ttsAudioCache.get(cleanText);
  if (!hit) return null;
  // Refresh LRU order
  ttsAudioCache.delete(cleanText);
  ttsAudioCache.set(cleanText, hit);
  return hit;
}

function setCachedTts(cleanText, result) {
  if (!cleanText || cleanText.length > 220 || !result?.buffer) return;
  if (ttsAudioCache.size >= MAX_TTS_CACHE) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(cleanText, result);
}

async function synthesizeGeminiTts({ cleanText, apiKey, ttsModel, voiceName, stylePrompt }) {
  const now = Date.now();
  const candidates = Array.from(
    new Set(
      [
        cachedWorkingTtsModel,
        ttsModel,
        'gemini-3.8-flash-lite-tts',
        'gemini-3.1-flash-tts-preview',
        'gemini-2.5-flash-preview-tts',
      ].filter((m) => m && (ttsModelCooldownUntil.get(m) || 0) <= now)
    )
  );

  if (candidates.length === 0) {
    throw new Error('All Gemini TTS models are in cooldown');
  }

  const speechStyle =
    stylePrompt ||
    'Speak naturally in a very sweet, warm, melodious young woman voice';

  let lastErr = null;
  for (const candidateModel of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      candidateModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(1800),
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `${speechStyle}: ${cleanText}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voiceName || 'Aoede',
                },
              },
            },
          },
        }),
      });
    } catch (err) {
      lastErr = err;
      if (cachedWorkingTtsModel === candidateModel) cachedWorkingTtsModel = '';
      // Do not stack multiple timeouts on a single live voice turn
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        ttsModelCooldownUntil.set(candidateModel, Date.now() + 600 * 1000);
        break;
      }
      continue;
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`Gemini TTS error (${res.status}): ${errText.slice(0, 180)}`);
      err.status = res.status;
      lastErr = err;
      if (cachedWorkingTtsModel === candidateModel) cachedWorkingTtsModel = '';
      if (res.status === 429) {
        // Quota is shared across Gemini TTS models; immediately cool down & fall back
        const until = Date.now() + 600 * 1000;
        for (const m of candidates) ttsModelCooldownUntil.set(m, until);
        break;
      }
      if (res.status === 404) {
        ttsModelCooldownUntil.set(candidateModel, Date.now() + 600 * 1000);
        continue;
      }
      if (res.status === 503) continue;
      throw err;
    }

    const data = await res.json();
    const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      lastErr = new Error('Gemini TTS returned empty audio');
      continue;
    }

    cachedWorkingTtsModel = candidateModel;
    const rawBuf = Buffer.from(inline.data, 'base64');
    const rateMatch = (inline.mimeType || '').match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const wavBuffer = inline.mimeType?.includes('wav')
      ? rawBuf
      : pcm16ToWav(rawBuf, sampleRate, 1);

    return {
      buffer: wavBuffer,
      voiceUsed: voiceName || 'Aoede',
      providerUsed: 'gemini-tts',
      contentType: 'audio/wav',
    };
  }

  throw lastErr || new Error('Gemini TTS unavailable');
}

const TTS_EDGE_FORMAT = OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3;
const WARM_POOL_MAX = 3;
const WARM_CLIENT_TTL_MS = 45 * 1000;
const warmEdgePool = new Map();
const prewarmInFlight = new Map();

function getEdgePool(voice) {
  let list = warmEdgePool.get(voice);
  if (!list) {
    list = [];
    warmEdgePool.set(voice, list);
  }
  return list;
}

function takeWarmEdgeClient(voice) {
  const pool = getEdgePool(voice);
  const now = Date.now();
  while (pool.length > 0) {
    const entry = pool.pop();
    if (now - entry.createdAt < WARM_CLIENT_TTL_MS) {
      return entry.tts;
    }
    try {
      entry.tts.close?.();
    } catch {
      // ignore
    }
  }
  return null;
}

function returnWarmEdgeClient(voice, tts) {
  if (!tts) return;
  const pool = getEdgePool(voice);
  if (pool.length >= WARM_POOL_MAX) {
    try {
      tts.close?.();
    } catch {
      // ignore
    }
    return;
  }
  pool.push({ tts, createdAt: Date.now() });
}

async function createConnectedEdgeClient(voice) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, TTS_EDGE_FORMAT);
  return tts;
}

/**
 * Pre-connects a reusable neural TTS WebSocket in parallel while Gemini streams text,
 * eliminating cold TLS/WebSocket handshake delay when Sentence #1 arrives.
 */
export function prewarmSpeechSocket(characterId) {
  const resolvedCharId = characterId || getAllSettings().activeCharacterId || 'maya-2d';
  const voice = getCharacterVoiceProfile(resolvedCharId)?.edgeVoice || 'hi-IN-SwaraNeural';
  const pool = getEdgePool(voice);
  const now = Date.now();
  const hasFresh = pool.some((entry) => now - entry.createdAt < WARM_CLIENT_TTL_MS);
  if (hasFresh || prewarmInFlight.has(voice)) return;

  const promise = createConnectedEdgeClient(voice)
    .then((tts) => {
      returnWarmEdgeClient(voice, tts);
    })
    .catch(() => {})
    .finally(() => {
      prewarmInFlight.delete(voice);
    });
  prewarmInFlight.set(voice, promise);
}

async function synthesizeFallbackEdgeNeural(cleanText, profile) {
  let lastErr = null;
  const attempts = [
    {
      voice: profile?.edgeVoice || 'hi-IN-SwaraNeural',
      rate: profile?.edgeRate ?? 0.98,
      pitch: profile?.edgePitch || '+6Hz',
    },
    {
      voice: 'hi-IN-SwaraNeural',
      rate: profile?.edgeRate ?? 0.98,
      pitch: profile?.edgePitch || '+6Hz',
    },
  ];
  for (const cfg of attempts) {
    // Try a pooled warm WebSocket first, then fall back to one fresh connection if stale
    for (let reuseAttempt = 0; reuseAttempt < 2; reuseAttempt += 1) {
      let tts = null;
      let isFresh = false;
      try {
        if (reuseAttempt === 0) {
          tts = takeWarmEdgeClient(cfg.voice);
          if (!tts && prewarmInFlight.has(cfg.voice)) {
            await prewarmInFlight.get(cfg.voice);
            tts = takeWarmEdgeClient(cfg.voice);
          }
        }
        if (!tts) {
          isFresh = true;
          tts = await createConnectedEdgeClient(cfg.voice);
        }

        const { audioStream } = tts.toStream(cleanText, { rate: cfg.rate, pitch: cfg.pitch });
        const chunks = [];
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          try {
            audioStream.destroy(new Error('Fallback TTS stream timeout'));
          } catch {
            // ignore
          }
        }, 8500);

        try {
          for await (const chunk of audioStream) {
            chunks.push(chunk);
          }
        } finally {
          clearTimeout(timer);
        }

        if (timedOut) throw new Error('Fallback TTS timed out');
        const buffer = Buffer.concat(chunks);
        if (buffer.length === 0) throw new Error('Fallback TTS returned empty audio');
        returnWarmEdgeClient(cfg.voice, tts);
        return {
          buffer,
          voiceUsed: `${cfg.voice} (${cfg.pitch})`,
          providerUsed: 'edge-neural-fallback',
          contentType: 'audio/mpeg',
        };
      } catch (err) {
        lastErr = err;
        try {
          tts?.close?.();
        } catch {
          // ignore
        }
        if (isFresh) break;
      }
    }
  }
  throw lastErr || new Error('Speech synthesis failed');
}

/**
 * Synthesizes natural, sweet female speech tailored to the selected character
 * (distinct Gemini & neural bilingual voice profiles for Maya, Aiko, Hana, and Sora).
 */
export async function synthesizeUnifiedSpeech({ text, characterId }) {
  const cleanText = formatConversationalText(text);
  if (!cleanText) {
    throw new Error('Cannot synthesize empty text');
  }

  const resolvedCharId = characterId || getAllSettings().activeCharacterId || 'maya-2d';
  const profile = getCharacterVoiceProfile(resolvedCharId);
  const cacheKey = `${profile.id}:${cleanText}`;

  const cached = getCachedTts(cacheKey);
  if (cached) {
    return cached;
  }

  const envConfig = getConfig();
  if (envConfig.geminiApiKey) {
    try {
      const result = await synthesizeGeminiTts({
        cleanText,
        apiKey: envConfig.geminiApiKey,
        ttsModel: envConfig.geminiTtsModel,
        voiceName: profile.geminiVoice || envConfig.geminiVoiceName,
        stylePrompt: profile.geminiStyle,
      });
      setCachedTts(cacheKey, result);
      return result;
    } catch (err) {
      console.warn('[TTS] Gemini TTS unavailable, using character neural voice:', err.message);
    }
  }

  const fallbackResult = await synthesizeFallbackEdgeNeural(cleanText, profile);
  setCachedTts(cacheKey, fallbackResult);
  return fallbackResult;
}

/**
 * Transcribes spoken audio using Gemini multimodal audio.
 */
export async function transcribeAudioBuffer({ buffer, mimeType = 'audio/webm', language = 'auto' }) {
  const envConfig = getConfig();
  if (!buffer || buffer.length < 400) {
    return { transcript: '', provider: 'none' };
  }

  if (!envConfig.geminiApiKey) {
    const err = new Error('GEMINI_API_KEY is required in Settings for server speech recognition.');
    err.status = 503;
    throw err;
  }

  const langHint =
    language === 'hi'
      ? 'Hindi (Devanagari)'
      : language === 'hinglish'
      ? 'Hindi (Devanagari) and English naturally mixed'
      : language === 'en'
      ? 'English'
      : 'English or Hindi (use Devanagari for Hindi words and English for English words)';

  const candidates = Array.from(
    new Set(
      [
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-flash-lite-latest',
        envConfig.geminiModel,
      ].filter(Boolean)
    )
  );

  let lastErr = null;
  for (const candidateModel of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      candidateModel
    )}:generateContent?key=${encodeURIComponent(envConfig.geminiApiKey)}`;

    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(4500),
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Transcribe ONLY clear human speech in ${langHint}. Output ONLY the exact spoken words. If the audio contains only background noise, fan hum, breathing, clicks, or no clear spoken words, output strictly [SILENCE].`,
                },
                {
                  inlineData: {
                    mimeType: mimeType.split(';')[0] || 'audio/webm',
                    data: buffer.toString('base64'),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.0,
            maxOutputTokens: 160,
            thinkingConfig: { thinkingLevel: 'minimal' },
          },
        }),
      });
    } catch (err) {
      lastErr = err;
      continue;
    }

    if (res.ok) {
      const data = await res.json();
      let transcript = (
        data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || ''
      ).trim();
      if (/\[?SILENCE\]?/i.test(transcript)) {
        transcript = '';
      }
      return { transcript, provider: `gemini-stt:${candidateModel}` };
    }

    const errTxt = await res.text().catch(() => '');
    lastErr = new Error(`Gemini STT error (${res.status}): ${errTxt.slice(0, 160)}`);
    if (res.status !== 404 && res.status !== 503 && res.status !== 429) {
      throw lastErr;
    }
  }
  throw lastErr || new Error('Gemini STT failed');
}

export function buildVisemeTimeline(text, rate = 1.0) {
  const clean = String(text || '').trim();
  const baseMsPerChar = 62 / Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
  const cues = [];
  let t = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i].toLowerCase();
    let viseme = 'sil';
    let weight = 0;

    if (/[aāअआा]/.test(ch)) {
      viseme = 'aa';
      weight = 0.9;
    } else if (/[iīeैइईएऐिीेै]/.test(ch)) {
      viseme = 'ih';
      weight = 0.72;
    } else if (/[uūoोौउऊओऔुू]/.test(ch)) {
      viseme = 'ou';
      weight = 0.8;
    } else if (/[bpmdfv]/.test(ch)) {
      viseme = 'ee';
      weight = 0.25;
    } else if (/[a-z\u0900-\u097F]/.test(ch)) {
      viseme = i % 2 === 0 ? 'aa' : 'ee';
      weight = 0.55;
    } else if (/[,;:]/.test(ch)) {
      t += baseMsPerChar * 2.2;
      continue;
    } else if (/[.!?।]/.test(ch)) {
      cues.push({ timeMs: Math.round(t), viseme: 'sil', weight: 0 });
      t += baseMsPerChar * 4;
      continue;
    }

    cues.push({ timeMs: Math.round(t), viseme, weight });
    t += baseMsPerChar;
  }

  cues.push({ timeMs: Math.round(t + 60), viseme: 'sil', weight: 0 });
  return {
    language: detectLanguage(clean),
    estimatedDurationMs: Math.round(t + 80),
    cues,
  };
}
