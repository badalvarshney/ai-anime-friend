import { getConfig } from '../config/env.js';
import { getDb } from '../db/database.js';
import {
  detectLanguage,
  extractAndStoreMemories,
  isValidUserName,
  retrieveRelevantMemories,
  upsertMemory,
} from './memoryService.js';

function saveParsedMemoryUpdates(memoryUpdates, sourceText, memoryEnabled, userId = 'guest') {
  if (!memoryEnabled || !Array.isArray(memoryUpdates) || memoryUpdates.length === 0) return;
  const nameKeys = new Set(['user_name', 'name', 'real_name', 'username']);
  for (const item of memoryUpdates) {
    const keyLower = String(item.key || '').trim().toLowerCase();
    if (nameKeys.has(keyLower)) {
      if (!isValidUserName(item.value)) continue;
      upsertMemory({
        category: 'profile',
        key: 'user_name',
        value: item.value.trim(),
        importance: 10,
        sourceMessage: String(sourceText || '').slice(0, 200),
        userId,
      });
    } else {
      upsertMemory({
        category: 'ai_note',
        key: item.key,
        value: item.value,
        importance: 7,
        sourceMessage: String(sourceText || '').slice(0, 200),
        userId,
      });
    }
  }
}
import {
  appendMessage,
  getRecentMessages,
  searchPastMessages,
} from './conversationService.js';
import { getAllSettings } from './settingsService.js';
import { prewarmSpeechSocket, synthesizeUnifiedSpeech } from './speechService.js';

async function attachInlineSpeech(text, includeAudio, characterId) {
  // For longer multi-sentence replies, skip blocking server TTS so text arrives immediately and client streams chunk #1 first
  if (!includeAudio || !text || text.length > 180) return {};
  try {
    const { buffer, contentType, providerUsed, voiceUsed } = await synthesizeUnifiedSpeech({
      text,
      characterId,
    });
    return {
      audioBase64: buffer.toString('base64'),
      audioMimeType: contentType,
      ttsProviderUsed: providerUsed,
      ttsVoiceUsed: voiceUsed,
    };
  } catch {
    return {};
  }
}

const VALID_EMOTIONS = new Set(['happy', 'thinking', 'surprised', 'sad', 'playful', 'neutral']);

function getActiveCharacter(characterId) {
  const db = getDb();
  return (
    db.prepare('SELECT * FROM characters WHERE id = ?').get(characterId) ||
    db.prepare('SELECT * FROM characters ORDER BY is_default DESC LIMIT 1').get()
  );
}

function buildSystemPrompt({ character, companionName, languagePreference, memories, pastSnippets }) {
  const name = companionName || character?.name || 'Maya';
  const personality =
    character?.personality_prompt ||
    `You are ${name}, a warm, caring, witty, and slightly playful anime virtual friend.`;

  const memoryLines = memories.length
    ? memories.map((m) => `- ${m.category} (${m.memory_key}): ${m.memory_value}`).join('\n')
    : 'No stored memories yet.';

  const snippetLines = pastSnippets.length
    ? pastSnippets.map((s) => `- [${s.role}]: ${s.content.slice(0, 140)}`).join('\n')
    : 'None.';

  const langInstruction =
    languagePreference === 'hi'
      ? 'Respond in natural conversational Hindi written strictly in pure Devanagari script (e.g., "मैं बिल्कुल ठीक हूँ, तुम बताओ आज क्या किया?"). Never write Hindi words in Roman/English letters.'
      : languagePreference === 'hinglish'
      ? 'Respond in natural conversational Hinglish (mixing Hindi and English smoothly). STRICT SCRIPT RULE FOR VOICE PRONUNCIATION: Always write ALL Hindi words in Devanagari script (e.g., मैं, आज, बहुत, क्या, यार, ठीक) and English words in English letters (e.g., Hey, weekend, coffee, awesome). GOOD example: "Hey! आज का दिन काफी busy था, अब बताओ weekend का क्या plan है?" BAD example (NEVER do this even if past messages did): "Hey! Aaj ka din kaafi busy tha".'
      : languagePreference === 'en'
      ? 'Respond in warm, natural conversational English.'
      : 'Match the user\'s language naturally: reply in English if they speak English; reply in pure Devanagari Hindi if they speak Hindi; if they mix Hindi and English (Hinglish), ALWAYS write every Hindi word in Devanagari script and English words in English letters (e.g., "Hey! आज काफी interesting दिन था, तुम बताओ कैसा रहा?") — never Romanize Hindi words.';

  return `${personality}

Core guidelines:
- Speak naturally like Google Gemini Live talking to a close friend: warm, clear, intelligent, and genuinely helpful.
- Match response length naturally to what the user asks:
  - For casual greetings or quick chitchat, reply warmly in 1 to 2 natural sentences.
  - Whenever the user asks a question, wants to learn a topic, asks "kya hai / what is / how does / explain / batao" (e.g., coding, React JS, AI, science, advice), give a clear, COMPLETE spoken explanation in 3 to 4 crisp conversational sentences covering what it is, key concepts/parts, and why it's useful — NEVER stop at a vague 1-line summary!
- Write everything smoothly as natural speech (no markdown bullets, no code blocks, no asterisks).
- ${langInstruction}
- Understand the user's mood and respond with empathy, gentle humor, or encouragement.
- Always begin your response with EXACTLY one emotion tag from:
  [emotion:happy], [emotion:playful], [emotion:thinking], [emotion:surprised], [emotion:sad], [emotion:neutral]
  followed by a single space and then your spoken response.
- Optionally, if the user shares an important new personal fact or preference worth remembering, append at the very end: [memory:key=short value].

Known facts & memories about your friend:
${memoryLines}

Relevant snippets from earlier conversations:
${snippetLines}`;
}

function parseAiOutput(rawText) {
  let text = (rawText || '').trim();
  let emotion = 'neutral';
  const memoryUpdates = [];

  const emotionMatch = text.match(/^\s*\[emotion:([a-zA-Z]+)\]\s*/i);
  if (emotionMatch) {
    const candidate = emotionMatch[1].toLowerCase();
    if (VALID_EMOTIONS.has(candidate)) {
      emotion = candidate;
    }
    text = text.slice(emotionMatch[0].length).trim();
  }

  text = text.replace(/\[memory:([^=\]]+)=([^\]]+)\]/gi, (_, key, val) => {
    memoryUpdates.push({ key: key.trim(), value: val.trim() });
    return '';
  }).trim();

  if (emotion === 'neutral') {
    if (/[!]|haha|hehe|yay|awesome|great|खुश|मस्त|बढ़िया/i.test(text)) {
      emotion = 'happy';
    } else if (/sorry|sad|दुख|बुरा|miss|उदास|tough/i.test(text)) {
      emotion = 'sad';
    } else if (/wow|really\?|क्या बात|सच में|whoa|oh!/i.test(text)) {
      emotion = 'surprised';
    } else if (/hmm|let me think|सोच|wonder|maybe/i.test(text)) {
      emotion = 'thinking';
    }
  }

  return { text, emotion, memoryUpdates };
}

let cachedWorkingGeminiModel = '';

function getGeminiCandidateModels(configuredModel) {
  const legacyOrSlow = new Set([
    'gemini-2.5-flash',
    'gemini-flash-latest',
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash-lite',
  ]);
  const primary = legacyOrSlow.has(configuredModel) ? 'gemini-3.1-flash-lite' : configuredModel;
  return Array.from(
    new Set(
      [
        cachedWorkingGeminiModel,
        primary,
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-flash-lite-latest',
      ].filter(Boolean)
    )
  );
}

/**
 * Extracts completed Sentence #1 from streamed output (after any [transcript:...] & [emotion:...] tags)
 * so TTS can start synthesizing Sentence #1 while Gemini streams Sentences #2+.
 */
function extractFirstSentenceCandidate(rawStream, expectTranscript) {
  let working = rawStream;
  if (expectTranscript) {
    const tEnd = working.indexOf(']');
    if (!working.trimStart().toLowerCase().startsWith('[transcript:') || tEnd === -1) return '';
    const tVal = working.slice(working.indexOf(':') + 1, tEnd).trim();
    if (!tVal || /^silence$/i.test(tVal)) return '';
    working = working.slice(tEnd + 1);
  }
  const trimmed = working.trimStart();
  if (trimmed.toLowerCase().startsWith('[emotion:')) {
    const eEnd = trimmed.indexOf(']');
    if (eEnd === -1) return '';
    working = trimmed.slice(eEnd + 1).trimStart();
  }
  const cleanWorking = working.replace(/\[memory:[^\]]*\]/gi, '').trimStart();
  const match = cleanWorking.match(/^([\s\S]{12,}?[.!?।])(?=\s|["'”’\n])/);
  return match ? match[1].trim() : '';
}

async function streamGeminiTurn({
  apiKey,
  model,
  systemPrompt,
  contents,
  temperature = 0.78,
  maxOutputTokens = 450,
  includeAudio = false,
  characterId = 'maya-2d',
  expectTranscript = false,
}) {
  if (includeAudio) {
    prewarmSpeechSocket(characterId);
  }
  const candidates = getGeminiCandidateModels(model);
  let lastErr = null;

  for (const candidateModel of candidates) {
    for (const useMinimalThinking of [true, false]) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        candidateModel
      )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

      const generationConfig = {
        temperature,
        topP: 0.9,
        maxOutputTokens,
        ...(useMinimalThinking ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}),
      };

      let response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8500),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig,
          }),
        });
      } catch (err) {
        lastErr = err;
        if (cachedWorkingGeminiModel === candidateModel) cachedWorkingGeminiModel = '';
        break;
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        lastErr = new Error(`Gemini API error (${response.status}): ${errBody.slice(0, 200)}`);
        if (response.status === 400 && useMinimalThinking) {
          continue;
        }
        if (cachedWorkingGeminiModel === candidateModel) cachedWorkingGeminiModel = '';
        if (response.status !== 404 && response.status !== 503 && response.status !== 429) {
          throw lastErr;
        }
        break;
      }

      const reader = response.body.getReader();
      const dec = new TextDecoder();
      let sseBuffer = '';
      let rawOutput = '';
      let firstSentenceText = '';
      let firstSentencePromise = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuffer += dec.decode(value, { stream: true });
        const lines = sseBuffer.split('\n');
        sseBuffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice(6).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsedChunk = JSON.parse(payload);
            const parts = parsedChunk?.candidates?.[0]?.content?.parts || [];
            const chunkText = parts.map((p) => p.text || '').join('');
            if (chunkText) {
              rawOutput += chunkText;
              if (includeAudio && !firstSentencePromise) {
                const candidateFirst = extractFirstSentenceCandidate(rawOutput, expectTranscript);
                if (candidateFirst) {
                  firstSentenceText = candidateFirst;
                  firstSentencePromise = synthesizeUnifiedSpeech({
                    text: candidateFirst,
                    characterId,
                  }).catch(() => null);
                }
              }
            }
          } catch {
            // ignore partial SSE JSON
          }
        }
      }

      if (rawOutput.trim()) {
        cachedWorkingGeminiModel = candidateModel;
        let prefetchedAudio = null;
        if (firstSentencePromise) {
          const synth = await firstSentencePromise;
          if (synth?.buffer) {
            prefetchedAudio = {
              audioBase64: synth.buffer.toString('base64'),
              audioMimeType: synth.contentType,
              ttsProviderUsed: synth.providerUsed,
              ttsVoiceUsed: synth.voiceUsed,
              audioFirstChunkText: firstSentenceText,
            };
          }
        }
        return { rawOutput: rawOutput.trim(), prefetchedAudio };
      }

      lastErr = new Error('Gemini API returned an empty response');
      break;
    }
  }
  throw lastErr || new Error('Gemini API call failed');
}

async function callGemini({
  apiKey,
  model,
  systemPrompt,
  history,
  userMessage,
  scriptReminder = '',
  includeAudio = false,
  characterId = 'maya-2d',
}) {
  const finalUserText = scriptReminder ? `${userMessage}\n\n${scriptReminder}` : userMessage;
  const contents = [
    ...history.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    { role: 'user', parts: [{ text: finalUserText }] },
  ];

  return streamGeminiTurn({
    apiKey,
    model,
    systemPrompt,
    contents,
    temperature: 0.78,
    maxOutputTokens: 450,
    includeAudio,
    characterId,
    expectTranscript: false,
  });
}

function generateOfflineFallbackReply({ userMessage, detectedLang, companionName, memories }) {
  const lower = userMessage.toLowerCase();
  const nameMem = memories.find((m) => m.memory_key === 'user_name');
  const friendName = nameMem ? nameMem.memory_value : '';
  const address = friendName ? ` ${friendName}` : '';

  if (/(hello|hi|hey|namaste|kaise ho|kaisi ho|how are you|sup)/i.test(lower)) {
    if (detectedLang === 'hi' || detectedLang === 'hinglish') {
      return `[emotion:happy] Hey${address}! मैं ${companionName} बोल रही हूँ, तुमसे बात करके बहुत अच्छा लगा। बताओ आज का दिन कैसा रहा?`;
    }
    return `[emotion:happy] Hey${address}! It's ${companionName}, and I'm so happy to hear from you! How is your day going?`;
  }

  if (/(sad|tired|upset|stressed|lonely|udaas|thak|bura)/i.test(lower)) {
    if (detectedLang === 'hi' || detectedLang === 'hinglish') {
      return `[emotion:sad] अरे${address}, सुनकर थोड़ा दुख हुआ। कोई बात नहीं, मैं यहीं हूँ तुम्हारे साथ।`;
    }
    return `[emotion:sad] Aw${address}, I'm really sorry you're feeling that way. I'm right here with you.`;
  }

  if (/(wow|amazing|awesome|cool|mast|badhiya)/i.test(lower)) {
    return detectedLang === 'hinglish' || detectedLang === 'hi'
      ? `[emotion:surprised] सच में?! सुनकर ही बहुत मज़ा आया${address}!`
      : `[emotion:surprised] Oh really?! That sounds awesome${address}, tell me more!`;
  }

  if (detectedLang === 'hi' || detectedLang === 'hinglish') {
    return `[emotion:thinking] हाँ${address}, यह बहुत interesting बात है! कृपया Settings में Gemini API key चेक करें।`;
  }
  return `[emotion:thinking] That's really interesting${address}! Please configure your Gemini API key in Settings for full AI conversations.`;
}

export async function generateCallGreeting({
  conversationId = 'default',
  languageOverride = 'auto',
  includeAudio = false,
  userId = 'guest',
}) {
  const settings = getAllSettings(userId);
  const memoryEnabled = settings.memoryEnabled !== false;
  const memories = memoryEnabled ? retrieveRelevantMemories('', 6, userId) : [];
  const nameMem = memories.find((m) => m.memory_key === 'user_name');
  const langMem = memories.find((m) => m.memory_key === 'preferred_language');
  const character = getActiveCharacter(settings.activeCharacterId);
  const companionName = character?.name || settings.companionName || 'Maya';

  const langSetting = languageOverride !== 'auto' ? languageOverride : settings.language;
  const prefLang =
    langSetting !== 'auto'
      ? langSetting
      : langMem?.memory_value?.toLowerCase().includes('hindi (devanagari)')
      ? 'hi'
      : langMem?.memory_value?.toLowerCase().includes('hinglish')
      ? 'hinglish'
      : 'en';

  const userName = nameMem?.memory_value ? ` ${nameMem.memory_value}` : '';
  let greetingText = '';
  if (prefLang === 'hi') {
    greetingText = `हे${userName}! मैं ${companionName} बोल रही हूँ। बताओ, कैसे हो आज?`;
  } else if (prefLang === 'hinglish') {
    greetingText = `Hey${userName}! मैं ${companionName} बोल रही हूँ... बताओ आज क्या हाल है?`;
  } else {
    greetingText = `Hey${userName}! It's ${companionName}. So good to hear you... how's your day going?`;
  }

  const msg = appendMessage({
    conversationId,
    role: 'assistant',
    content: greetingText,
    emotion: 'happy',
    language: prefLang,
    userId,
  });

  const audioPayload = await attachInlineSpeech(
    greetingText,
    includeAudio,
    character?.id || settings.activeCharacterId
  );

  return {
    conversationId: msg.conversation_id || conversationId,
    assistantMessage: msg,
    emotion: 'happy',
    language: prefLang,
    ...audioPayload,
  };
}

export async function processChatTurn({
  conversationId = 'default',
  message,
  languageOverride,
  includeAudio = false,
  userId = 'guest',
}) {
  const settings = getAllSettings(userId);
  const envConfig = getConfig();
  const memoryEnabled = settings.memoryEnabled !== false;
  const detectedLang =
    languageOverride && languageOverride !== 'auto'
      ? languageOverride
      : detectLanguage(message);

  const userMsgRecord = appendMessage({
    conversationId,
    role: 'user',
    content: message,
    emotion: 'neutral',
    language: detectedLang,
    userId,
  });
  const actualConvId = userMsgRecord.conversation_id || conversationId;

  const newlyExtracted = extractAndStoreMemories(message, memoryEnabled, userId);
  const relevantMemories = memoryEnabled ? retrieveRelevantMemories(message, 4, userId) : [];
  const pastSnippets = memoryEnabled ? searchPastMessages(message, actualConvId, 1, userId) : [];
  const history = getRecentMessages(actualConvId, 4, userId).slice(0, -1);
  const character = getActiveCharacter(settings.activeCharacterId);
  const companionName = character?.name || settings.companionName || 'Maya';
  const wantAudio = includeAudio && settings.autoSpeak !== false;

  const effectiveLanguage =
    languageOverride && languageOverride !== 'auto'
      ? languageOverride
      : settings.language === 'auto'
      ? detectedLang
      : settings.language;

  const systemPrompt = buildSystemPrompt({
    character,
    companionName,
    languagePreference: effectiveLanguage,
    memories: relevantMemories,
    pastSnippets,
  });

  let rawReply = '';
  let prefetchedAudio = null;
  let providerUsed = 'gemini';
  let fallbackReason = null;

  const scriptReminder =
    effectiveLanguage === 'hi'
      ? '(Write your entire reply in pure Devanagari Hindi script with [emotion:...] prefix)'
      : effectiveLanguage === 'hinglish'
      ? '(Important: Write ALL Hindi words in Devanagari script and English words in English letters, e.g., "[emotion:happy] हाँ यार, आज का weather सच में बहुत nice है!". Never write Romanized Hindi like aaj/tum/kya.)'
      : '';

  try {
    if (!envConfig.geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured');
    }
    const streamed = await callGemini({
      apiKey: envConfig.geminiApiKey,
      model: settings.geminiModel || envConfig.geminiModel,
      systemPrompt,
      history,
      userMessage: message,
      scriptReminder,
      includeAudio: wantAudio,
      characterId: character?.id || settings.activeCharacterId,
    });
    rawReply = streamed.rawOutput;
    prefetchedAudio = streamed.prefetchedAudio;
  } catch (err) {
    fallbackReason = err.message;
    providerUsed = 'gemini-offline-fallback';
    rawReply = generateOfflineFallbackReply({
      userMessage: message,
      detectedLang,
      companionName,
      memories: relevantMemories,
    });
  }

  const parsed = parseAiOutput(rawReply);
  saveParsedMemoryUpdates(parsed.memoryUpdates, message, memoryEnabled, userId);

  const assistantMsgRecord = appendMessage({
    conversationId: actualConvId,
    role: 'assistant',
    content: parsed.text,
    emotion: parsed.emotion,
    language: detectedLang,
    userId,
  });

  let audioPayload = {};
  if (wantAudio) {
    if (prefetchedAudio?.audioBase64) {
      audioPayload =
        prefetchedAudio.audioFirstChunkText &&
        parsed.text.trim().length > prefetchedAudio.audioFirstChunkText.length + 3
          ? prefetchedAudio
          : {
              audioBase64: prefetchedAudio.audioBase64,
              audioMimeType: prefetchedAudio.audioMimeType,
              ttsProviderUsed: prefetchedAudio.ttsProviderUsed,
              ttsVoiceUsed: prefetchedAudio.ttsVoiceUsed,
            };
    } else {
      audioPayload = await attachInlineSpeech(
        parsed.text,
        true,
        character?.id || settings.activeCharacterId
      );
    }
  }

  return {
    conversationId: actualConvId,
    userMessage: userMsgRecord,
    assistantMessage: assistantMsgRecord,
    emotion: parsed.emotion,
    language: detectedLang,
    providerUsed,
    fallbackReason,
    memoriesSavedCount: newlyExtracted.length + parsed.memoryUpdates.length,
    ...audioPayload,
  };
}

/**
 * Single-roundtrip low-latency Gemini voice turn:
 * Listens to user audio, transcribes Hindi/English naturally, and replies in one call.
 */
export async function processVoiceTurn({
  audioBuffer,
  mimeType = 'audio/webm',
  conversationId = 'default',
  languageOverride = 'auto',
  includeAudio = true,
  userId = 'guest',
}) {
  const settings = getAllSettings(userId);
  const envConfig = getConfig();
  if (!envConfig.geminiApiKey) {
    const err = new Error('GEMINI_API_KEY is required in Settings for Gemini voice conversation.');
    err.status = 503;
    throw err;
  }

  const memoryEnabled = settings.memoryEnabled !== false;
  const relevantMemories = memoryEnabled ? retrieveRelevantMemories('', 4, userId) : [];
  const history = getRecentMessages(conversationId, 4, userId);
  const character = getActiveCharacter(settings.activeCharacterId);
  const companionName = character?.name || settings.companionName || 'Maya';
  const wantAudio = includeAudio && settings.autoSpeak !== false;
  const langPref =
    languageOverride && languageOverride !== 'auto' ? languageOverride : settings.language;

  const systemPrompt = buildSystemPrompt({
    character,
    companionName,
    languagePreference: langPref,
    memories: relevantMemories,
    pastSnippets: [],
  });

  const voicePrompt = `${systemPrompt}

CRITICAL VOICE-TURN FORMAT:
The user pressed the Speak button to talk directly to you. Listen carefully to their voice clip.
1. Focus on the primary speaker's voice and transcribe what they said even if there is mild room sound.
2. Output ONLY [transcript:SILENCE] if the clip is completely empty or has zero intelligible human words.
3. Otherwise, output EXACTLY two lines:
[transcript:exact words the user spoke (use Devanagari for Hindi words, English for English words)]
[emotion:happy|playful|thinking|surprised|sad|neutral] Your complete, helpful natural spoken reply (start with a crisp 5-10 word opening sentence so playback begins immediately; if they asked a question or "kya hai/batao", explain clearly in 2-3 more crisp spoken sentences just like Gemini; use pure Devanagari for EVERY Hindi word like मैं/आज/क्या and English ONLY for English/tech words like React/library/UI/component, NEVER Romanized Hindi like aaj/tum/bahut).`;

  const contents = [
    ...history.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    {
      role: 'user',
      parts: [
        { text: 'Listen to this voice message and respond naturally.' },
        {
          inlineData: {
            mimeType: mimeType.split(';')[0] || 'audio/webm',
            data: audioBuffer.toString('base64'),
          },
        },
      ],
    },
  ];

  const { rawOutput, prefetchedAudio } = await streamGeminiTurn({
    apiKey: envConfig.geminiApiKey,
    model: settings.geminiModel,
    systemPrompt: voicePrompt,
    contents,
    temperature: 0.75,
    maxOutputTokens: 450,
    includeAudio: wantAudio,
    characterId: character?.id || settings.activeCharacterId,
    expectTranscript: true,
  });

  const transcriptMatch = rawOutput.match(/\[transcript:([^\]]*)\]/i);
  const transcript = (transcriptMatch?.[1] || '').trim();
  if (!transcript || /^SILENCE$/i.test(transcript)) {
    return { ignored: true, transcript: '', reason: 'silence' };
  }

  const replyRaw = rawOutput.replace(/\[transcript:[^\]]*\]/i, '').trim();
  const parsed = parseAiOutput(replyRaw);
  const detectedLang =
    langPref && langPref !== 'auto' ? langPref : detectLanguage(transcript);

  const userMsgRecord = appendMessage({
    conversationId,
    role: 'user',
    content: transcript,
    emotion: 'neutral',
    language: detectedLang,
    userId,
  });
  const actualConvId = userMsgRecord.conversation_id || conversationId;

  const newlyExtracted = extractAndStoreMemories(transcript, memoryEnabled, userId);
  saveParsedMemoryUpdates(parsed.memoryUpdates, transcript, memoryEnabled, userId);

  const assistantMsgRecord = appendMessage({
    conversationId: actualConvId,
    role: 'assistant',
    content: parsed.text,
    emotion: parsed.emotion,
    language: detectedLang,
    userId,
  });

  let audioPayload = {};
  if (wantAudio) {
    if (prefetchedAudio?.audioBase64) {
      audioPayload =
        prefetchedAudio.audioFirstChunkText &&
        parsed.text.trim().length > prefetchedAudio.audioFirstChunkText.length + 3
          ? prefetchedAudio
          : {
              audioBase64: prefetchedAudio.audioBase64,
              audioMimeType: prefetchedAudio.audioMimeType,
              ttsProviderUsed: prefetchedAudio.ttsProviderUsed,
              ttsVoiceUsed: prefetchedAudio.ttsVoiceUsed,
            };
    } else {
      audioPayload = await attachInlineSpeech(
        parsed.text,
        true,
        character?.id || settings.activeCharacterId
      );
    }
  }

  return {
    ignored: false,
    transcript,
    conversationId: actualConvId,
    userMessage: userMsgRecord,
    assistantMessage: assistantMsgRecord,
    emotion: parsed.emotion,
    language: detectedLang,
    providerUsed: 'gemini-voice',
    memoriesSavedCount: newlyExtracted.length + parsed.memoryUpdates.length,
    ...audioPayload,
  };
}
