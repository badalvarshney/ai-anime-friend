import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBase } from '../services/api.js';

const REMOTE_CONTROL_KEY = 'ai_anime_remote_earphone_v1';

function readRemoteControlPref() {
  try {
    const raw = localStorage.getItem(REMOTE_CONTROL_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

/** Generates an in-memory 1-second silent 8-bit PCM WAV Blob URL (0x80 = zero DC offset, zero clicks). */
function createSilentLoopWavUrl() {
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const writeStr = (offset, s) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);
  new Uint8Array(buffer, 44).fill(0x80);
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

function encodeFloat32Wav(chunks, sourceSampleRate) {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  // Downsample gently to 16kHz mono for fast uploads while keeping speech crisp
  const targetRate = 16000;
  let samples = merged;
  let outRate = sourceSampleRate;
  if (sourceSampleRate > 20000) {
    const ratio = sourceSampleRate / targetRate;
    const outLen = Math.max(1, Math.floor(merged.length / ratio));
    samples = new Float32Array(outLen);
    for (let i = 0; i < outLen; i += 1) {
      samples[i] = merged[Math.min(merged.length - 1, Math.floor(i * ratio))];
    }
    outRate = targetRate;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (pos, s) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(pos + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

let sharedCueCtx = null;

function playMicCueTone(kind = 'start') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedCueCtx || sharedCueCtx.state === 'closed') {
      sharedCueCtx = new AudioCtx();
    }
    if (sharedCueCtx.state === 'suspended') {
      sharedCueCtx.resume().catch(() => {});
    }
    const now = sharedCueCtx.currentTime;
    const tones =
      kind === 'start'
        ? [
            [620, 0, 0.055],
            [880, 0.06, 0.075],
          ]
        : kind === 'cancel'
        ? [[420, 0, 0.09]]
        : [
            [880, 0, 0.05],
            [640, 0.055, 0.075],
          ];

    for (const [freq, delay, dur] of tones) {
      const osc = sharedCueCtx.createOscillator();
      const gain = sharedCueCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.045, now + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(sharedCueCtx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.01);
    }
  } catch {
    // ignore WebAudio restrictions
  }
}

function isLikelyEcho(heardText, lastSpokenText) {
  if (!heardText || !lastSpokenText) return false;
  const a = heardText.toLowerCase().replace(/[^a-z0-9\u0900-\u097F\s]/g, '').trim();
  const b = lastSpokenText.toLowerCase().replace(/[^a-z0-9\u0900-\u097F\s]/g, '').trim();
  if (!a || !b) return false;
  if (b.includes(a) && a.length >= 4) return true;
  const wordsA = a.split(/\s+/);
  const wordsB = new Set(b.split(/\s+/));
  const overlap = wordsA.filter((w) => w.length > 2 && wordsB.has(w)).length;
  return wordsA.length >= 2 && overlap / wordsA.length >= 0.75;
}

/**
 * Extracts a 60fps sample-accurate lip-sync envelope directly from the decoded TTS audio waveform.
 * Never routes output audio through AudioContext, so speaker/earphone audio stays 100% direct.
 */
async function extractAudioLipSyncFrames(arrayBuffer) {
  try {
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtx) return null;
    const decoder = new OfflineCtx(1, 1, 24000);
    const audioBuffer = await decoder.decodeAudioData(arrayBuffer.slice(0));
    const samples = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;
    const fps = 60;
    const step = Math.max(1, Math.floor(sampleRate / fps));
    const frameCount = Math.ceil(samples.length / step);

    const rawRms = new Float32Array(frameCount);
    const rawZcr = new Float32Array(frameCount);

    for (let f = 0; f < frameCount; f += 1) {
      const start = f * step;
      const end = Math.min(samples.length, start + step);
      let sumSq = 0;
      let crossings = 0;
      let prev = samples[start] || 0;
      for (let i = start; i < end; i += 1) {
        const s = samples[i];
        sumSq += s * s;
        if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) crossings += 1;
        prev = s;
      }
      const len = Math.max(1, end - start);
      rawRms[f] = Math.sqrt(sumSq / len);
      rawZcr[f] = crossings / len;
    }

    // Use 95th-percentile RMS so loudness normalization matches natural speech dynamics
    const sorted = Array.from(rawRms).sort((a, b) => a - b);
    const refPeak = Math.max(0.06, sorted[Math.floor(sorted.length * 0.95)] || 0.12);
    const silenceGate = 0.014;

    const frames = new Array(frameCount);
    let smoothAmp = 0;
    for (let f = 0; f < frameCount; f += 1) {
      const gated = Math.max(0, rawRms[f] - silenceGate);
      const norm = Math.min(1, gated / Math.max(0.03, refPeak - silenceGate));
      // Shape curve slightly for natural anime jaw motion
      const shaped = norm > 0 ? Math.pow(norm, 0.78) : 0;
      smoothAmp = smoothAmp * 0.35 + shaped * 0.65;

      const zcr = rawZcr[f];
      let aa = 0;
      let ih = 0;
      let ou = 0;
      let ee = 0;
      if (smoothAmp > 0.05) {
        if (zcr > 0.22) {
          // Crisp consonants / bright 'i'/'e' vowels
          ih = smoothAmp * 0.85;
          ee = smoothAmp * 0.65;
        } else if (zcr < 0.08 && smoothAmp < 0.65) {
          // Rounded 'o'/'u' syllables
          ou = smoothAmp * 0.9;
          aa = smoothAmp * 0.35;
        } else {
          // Open vocal energy ('a')
          aa = smoothAmp;
          ih = smoothAmp * 0.2;
        }
      }
      frames[f] = { aa, ih, ou, ee, oh: ou * 0.8, intensity: smoothAmp };
    }
    return frames;
  } catch {
    return null;
  }
}

function buildLocalVisemeCues(text, rate = 1.0) {
  const clean = String(text || '').trim();
  const baseMs = 60 / Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
  const cues = [];
  let t = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i].toLowerCase();
    let viseme = 'sil';
    let weight = 0;

    if (/[aāअआा]/.test(ch)) {
      viseme = 'aa';
      weight = 0.92;
    } else if (/[iīeैइईएऐिीेै]/.test(ch)) {
      viseme = 'ih';
      weight = 0.72;
    } else if (/[uūoोौउऊओऔुू]/.test(ch)) {
      viseme = 'ou';
      weight = 0.82;
    } else if (/[bpmdfv]/.test(ch)) {
      viseme = 'ee';
      weight = 0.25;
    } else if (/[a-z\u0900-\u097F]/.test(ch)) {
      viseme = i % 2 === 0 ? 'aa' : 'ee';
      weight = 0.55;
    } else if (/[,;:]/.test(ch)) {
      t += baseMs * 2.4;
      continue;
    } else if (/[.!?।]/.test(ch)) {
      cues.push({ timeMs: t, viseme: 'sil', weight: 0, charIndex: i });
      t += baseMs * 3.8;
      continue;
    }
    cues.push({ timeMs: t, viseme, weight, charIndex: i });
    t += baseMs;
  }

  cues.push({ timeMs: t + 60, viseme: 'sil', weight: 0, charIndex: clean.length });
  return cues;
}

function base64ToBlob(base64, mimeType = 'audio/wav') {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

function splitSpeakChunks(text) {
  const clean = String(text || '').trim();
  if (!clean || clean.length <= 180) return clean ? [clean] : [];
  const rawSentences = clean.split(/(?<=[.!?।])\s+/).filter(Boolean);
  if (rawSentences.length <= 1) return [clean];

  // Keep Sentence #1 standalone so playback starts immediately, then group rest into ~220-char chunks
  const chunks = [];
  let first = rawSentences[0];
  let idx = 1;
  while (first.length < 40 && idx < rawSentences.length) {
    first = `${first} ${rawSentences[idx]}`;
    idx += 1;
  }
  chunks.push(first);

  let buf = '';
  for (; idx < rawSentences.length; idx += 1) {
    const s = rawSentences[idx];
    if (buf && buf.length + s.length + 1 > 220) {
      chunks.push(buf);
      buf = s;
    } else {
      buf = buf ? `${buf} ${s}` : s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/**
 * Push-to-Talk & Tap-to-Speak Voice Manager:
 * - Zero always-on mic listening or spurious VAD triggers
 * - Opens hardware mic cleanly on press/tap with Auto-Gain & Vocal Bandpass (160Hz-4200Hz)
 * - Releases hardware mic tracks immediately on Send or Cancel
 * - Single-roundtrip Gemini voice-turn STT + reply + audio playback + 60fps waveform lip-sync
 */
export function useLiveCall({
  settings,
  characterId,
  companionName = 'Maya',
  onVoiceAudioTurn,
  onInterrupt,
  onRemoteOpenSpeak,
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isCallActive, setIsCallActive] = useState(false);
  const [isCallMicMuted, setIsCallMicMuted] = useState(false);
  const [isCallSpeechDetected, setIsCallSpeechDetected] = useState(false);
  const [remoteControlEnabled, setRemoteControlEnabled] = useState(() => readRemoteControlPref());
  const [lastHeard, setLastHeard] = useState('');
  const [micPermission, setMicPermission] = useState('prompt');
  const [callError, setCallError] = useState('');
  const [audioDevices, setAudioDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const visemeRef = useRef({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0, intensity: 0 });
  const isRecordingRef = useRef(false);
  isRecordingRef.current = isRecording;
  const isSpeakingRef = useRef(false);
  isSpeakingRef.current = isSpeaking;
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;
  const isCallActiveRef = useRef(false);
  isCallActiveRef.current = isCallActive;
  const isCallMicMutedRef = useRef(false);
  isCallMicMutedRef.current = isCallMicMuted;
  const remoteControlRef = useRef(remoteControlEnabled);
  remoteControlRef.current = remoteControlEnabled;

  const micStreamRef = useRef(null);
  const micCtxRef = useRef(null);
  const micLevelRef = useRef(0);
  const meterTimerRef = useRef(null);
  const recorderRef = useRef(null);
  const recordChunksRef = useRef([]);
  const cancelSendRef = useRef(false);
  const inFlightTurnRef = useRef(false);
  const activeTurnIdRef = useRef(0);
  const startingMicRef = useRef(false);
  const callStreamRef = useRef(null);
  const callCtxRef = useRef(null);
  const callProcRef = useRef(null);
  const lastRemoteTriggerAtRef = useRef(0);
  const lastSpokenRef = useRef({ text: '', lang: 'en', endedAt: 0 });

  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const remoteAnchorAudioRef = useRef(null);
  const remoteAnchorUrlRef = useRef(null);
  const ttsAbortRef = useRef(null);
  const lipSyncRafRef = useRef(null);

  const onVoiceAudioTurnRef = useRef(onVoiceAudioTurn);
  onVoiceAudioTurnRef.current = onVoiceAudioTurn;
  const onInterruptRef = useRef(onInterrupt);
  onInterruptRef.current = onInterrupt;
  const onRemoteOpenSpeakRef = useRef(onRemoteOpenSpeak);
  onRemoteOpenSpeakRef.current = onRemoteOpenSpeak;
  const characterIdRef = useRef(characterId);
  characterIdRef.current = characterId;
  const companionNameRef = useRef(companionName);
  companionNameRef.current = companionName;

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      return;
    }
    navigator.permissions
      ?.query({ name: 'microphone' })
      .then((status) => {
        setMicPermission(status.state);
        status.onchange = () => setMicPermission(status.state);
      })
      .catch(() => {});

    navigator.mediaDevices
      .enumerateDevices?.()
      .then((devices) => setAudioDevices(devices.filter((d) => d.kind === 'audioinput')))
      .catch(() => {});
  }, []);

  const ensureRemoteAnchor = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (!remoteControlRef.current) {
      if (remoteAnchorAudioRef.current) {
        remoteAnchorAudioRef.current.pause();
      }
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'none';
        } catch {
          // ignore
        }
      }
      return;
    }

    if (!remoteAnchorAudioRef.current) {
      const anchor = new Audio();
      anchor.loop = true;
      anchor.volume = 0.001;
      anchor.playsInline = true;
      remoteAnchorUrlRef.current = createSilentLoopWavUrl();
      anchor.src = remoteAnchorUrlRef.current;
      remoteAnchorAudioRef.current = anchor;
    }

    const anchor = remoteAnchorAudioRef.current;
    if (isRecordingRef.current) {
      anchor.pause();
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'paused';
        } catch {
          // ignore
        }
      }
      return;
    }

    if (!isSpeakingRef.current && anchor.paused) {
      anchor.play().catch(() => {});
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'playing';
      } catch {
        // ignore
      }
    }
  }, []);

  // Pre-create single persistent audio element & arm Bluetooth/earphone MediaSession anchor on user gesture
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (!audioRef.current) audioRef.current = new Audio();

    const unlock = () => {
      const el = audioRef.current;
      if (el && el.dataset.unlocked !== '1') {
        el.dataset.unlocked = '1';
        if (!el.src) {
          el.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
          el.volume = 0.01;
          el.play()
            .then(() => {
              el.pause();
              el.volume = 1.0;
            })
            .catch(() => {
              el.dataset.unlocked = '0';
            });
        }
      }
      ensureRemoteAnchor();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      if (remoteAnchorAudioRef.current) {
        remoteAnchorAudioRef.current.pause();
        remoteAnchorAudioRef.current.removeAttribute('src');
        remoteAnchorAudioRef.current = null;
      }
      if (remoteAnchorUrlRef.current) {
        URL.revokeObjectURL(remoteAnchorUrlRef.current);
        remoteAnchorUrlRef.current = null;
      }
    };
  }, [ensureRemoteAnchor]);

  const resetVisemes = useCallback(() => {
    if (lipSyncRafRef.current) {
      cancelAnimationFrame(lipSyncRafRef.current);
      lipSyncRafRef.current = null;
    }
    visemeRef.current = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0, intensity: 0 };
  }, []);

  const interruptSpeech = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (isSpeakingRef.current) {
      lastSpokenRef.current.endedAt = Date.now();
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    resetVisemes();
  }, [resetVisemes]);

  const speak = useCallback(
    async (text, detectedLang = 'en', _emotion = 'happy', preloadedAudio = null) => {
      if (!text) return;
      lastSpokenRef.current = { text, lang: detectedLang, endedAt: 0 };

      if (isMutedRef.current || settings?.autoSpeak === false) {
        return;
      }

      interruptSpeech();

      const controller = new AbortController();
      ttsAbortRef.current = controller;

      const playSingleBlob = (blob, chunkText) =>
        new Promise((resolve, reject) => {
          if (controller.signal.aborted || isMutedRef.current) {
            resolve();
            return;
          }

          let audioFrames = null;
          blob
            .arrayBuffer()
            .then((buf) => extractAudioLipSyncFrames(buf))
            .then((frames) => {
              if (!controller.signal.aborted && frames) {
                audioFrames = frames;
              }
            })
            .catch(() => {});

          if (audioUrlRef.current) {
            URL.revokeObjectURL(audioUrlRef.current);
          }
          const objectUrl = URL.createObjectURL(blob);
          audioUrlRef.current = objectUrl;
          if (!audioRef.current) audioRef.current = new Audio();
          const audio = audioRef.current;
          audio.src = objectUrl;
          audio.muted = false;
          audio.volume = 1.0;

          const fallbackCues = buildLocalVisemeCues(chunkText, 1.0);
          const totalCueMs = fallbackCues[fallbackCues.length - 1]?.timeMs || 1000;
          let settled = false;

          const finish = () => {
            if (settled) return;
            settled = true;
            controller.signal.removeEventListener('abort', onAbort);
            resolve();
          };

          const onAbort = () => {
            audio.onplay = null;
            audio.onended = null;
            audio.onerror = null;
            try {
              audio.pause();
            } catch {
              // ignore
            }
            finish();
          };

          controller.signal.addEventListener('abort', onAbort, { once: true });

          const animateLipSync = () => {
            if (controller.signal.aborted || !audioRef.current || audioRef.current.paused || audioRef.current.ended) return;

            if (audioFrames && audioFrames.length > 0) {
              const idx = Math.min(
                audioFrames.length - 1,
                Math.max(0, Math.floor(audio.currentTime * 60))
              );
              visemeRef.current = audioFrames[idx];
            } else if (fallbackCues) {
              const durationMs =
                Number.isFinite(audio.duration) && audio.duration > 0
                  ? audio.duration * 1000
                  : totalCueMs;
              const ratio = durationMs > 0 ? (audio.currentTime * 1000) / durationMs : 0;
              const cueMs = ratio * totalCueMs;

              let cue = fallbackCues[0] || { viseme: 'aa', weight: 0.5 };
              for (let i = 0; i < fallbackCues.length; i += 1) {
                if (fallbackCues[i].timeMs <= cueMs) cue = fallbackCues[i];
                else break;
              }
              const amp = cue.viseme === 'sil' ? 0 : Math.min(1, cue.weight);
              const next = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0, intensity: amp };
              if (cue.viseme !== 'sil') next[cue.viseme] = amp;
              visemeRef.current = next;
            }

            lipSyncRafRef.current = requestAnimationFrame(animateLipSync);
          };

          audio.onplay = () => {
            if (controller.signal.aborted) {
              onAbort();
              return;
            }
            isSpeakingRef.current = true;
            setIsSpeaking(true);
            setCallError('');
            if (lipSyncRafRef.current) cancelAnimationFrame(lipSyncRafRef.current);
            lipSyncRafRef.current = requestAnimationFrame(animateLipSync);
          };

          audio.onended = finish;

          audio.onerror = finish;

          audio.play().catch((err) => {
            controller.signal.removeEventListener('abort', onAbort);
            if (controller.signal.aborted) {
              finish();
            } else {
              reject(err);
            }
          });
        });

      try {
        if (preloadedAudio?.base64) {
          const firstBlob = base64ToBlob(
            preloadedAudio.base64,
            preloadedAudio.mimeType || 'audio/wav'
          );
          const firstText = preloadedAudio.firstChunkText || text;
          const remainingText = preloadedAudio.firstChunkText
            ? text.slice(preloadedAudio.firstChunkText.length).trim()
            : '';
          const remChunks = remainingText ? splitSpeakChunks(remainingText) : [];
          // Start synthesizing remaining sentences in parallel immediately while Sentence #1 plays at 0ms
          const remPromises = remChunks.map((chunk) =>
            fetch(`${getApiBase()}/speech/tts`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({ text: chunk, characterId: characterIdRef.current }),
            }).then((res) => {
              if (!res.ok) throw new Error(`TTS error (${res.status})`);
              return res.blob();
            })
          );

          await playSingleBlob(firstBlob, firstText);
          for (let i = 0; i < remChunks.length; i += 1) {
            if (controller.signal.aborted || isMutedRef.current) break;
            const blob = await remPromises[i];
            await playSingleBlob(blob, remChunks[i]);
          }
        } else {
          const chunks = splitSpeakChunks(text);
          // Fire sentence TTS requests in parallel so chunk #1 starts fast and chunks #2+ wait 0ms
          const blobPromises = chunks.map((chunk) =>
            fetch(`${getApiBase()}/speech/tts`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({ text: chunk, characterId: characterIdRef.current }),
            }).then((res) => {
              if (!res.ok) throw new Error(`TTS error (${res.status})`);
              return res.blob();
            })
          );

          for (let i = 0; i < chunks.length; i += 1) {
            if (controller.signal.aborted || isMutedRef.current) break;
            const blob = await blobPromises[i];
            await playSingleBlob(blob, chunks[i]);
          }
        }

        if (!controller.signal.aborted) {
          isSpeakingRef.current = false;
          lastSpokenRef.current.endedAt = Date.now();
          setIsSpeaking(false);
          resetVisemes();
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        resetVisemes();
        if (err?.name === 'NotAllowedError') {
          setCallError('Audio playback needs a tap on the page to start.');
        } else {
          setCallError(`Voice synthesis issue: ${err.message}`);
        }
      }
    },
    [settings?.autoSpeak, interruptSpeech, resetVisemes]
  );

  const cleanupMicResources = useCallback(() => {
    if (meterTimerRef.current) {
      clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    micLevelRef.current = 0;
    setRecordingSeconds(0);
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
  }, []);

  const requestMicPermission = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      setCallError('Microphone is not supported in this browser.');
      return null;
    }
    try {
      const audioConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        ...(selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : {}),
      };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      setMicPermission('granted');
      setCallError('');
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => setAudioDevices(devices.filter((d) => d.kind === 'audioinput')))
        .catch(() => {});
      return stream;
    } catch (err) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setMicPermission('denied');
        setCallError('Microphone permission denied. Please allow access in your browser bar.');
      } else if (err.name === 'NotFoundError') {
        setCallError('No microphone detected. Please connect a microphone.');
      } else {
        setCallError(`Microphone error: ${err.message}`);
      }
      return null;
    }
  }, [selectedDeviceId]);

  const sendRecordedAudioTurn = useCallback(
    async (blob) => {
      if (!blob || blob.size < 350 || !onVoiceAudioTurnRef.current) return;
      const myTurnId = ++activeTurnIdRef.current;
      inFlightTurnRef.current = true;
      try {
        const res = await onVoiceAudioTurnRef.current(blob);
        inFlightTurnRef.current = false;
        // Discard response if user interrupted with a newer turn while waiting
        if (activeTurnIdRef.current !== myTurnId) return;
        if (res?.ignored) {
          setLastHeard('(Awaz clear nahi aayi — dubara try karein)');
          return;
        }
        if (res?.transcript) setLastHeard(res.transcript);
        if (res?.assistantMessage?.content) {
          const inlineAudio = res.audioBase64
            ? {
                base64: res.audioBase64,
                mimeType: res.audioMimeType,
                firstChunkText: res.audioFirstChunkText,
              }
            : null;
          speak(res.assistantMessage.content, res.language, res.emotion, inlineAudio);
        }
      } catch (err) {
        setCallError(`Voice turn error: ${err.message}`);
      } finally {
        inFlightTurnRef.current = false;
      }
    },
    [speak]
  );

  const endCall = useCallback(() => {
    isCallActiveRef.current = false;
    setIsCallActive(false);
    setIsCallSpeechDetected(false);
    setIsCallMicMuted(false);
    isCallMicMutedRef.current = false;
    if (callProcRef.current) {
      try {
        callProcRef.current.disconnect();
        callProcRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      callProcRef.current = null;
    }
    if (callCtxRef.current) {
      callCtxRef.current.close().catch(() => {});
      callCtxRef.current = null;
    }
    if (callStreamRef.current) {
      callStreamRef.current.getTracks().forEach((t) => t.stop());
      callStreamRef.current = null;
    }
    activeTurnIdRef.current += 1;
    interruptSpeech();
    ensureRemoteAnchor();
  }, [ensureRemoteAnchor, interruptSpeech]);

  const startCall = useCallback(async () => {
    if (isCallActiveRef.current) return true;
    setCallError('');
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.dataset.unlocked = '1';

    const stream = await requestMicPermission();
    if (!stream) return false;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      stream.getTracks().forEach((t) => t.stop());
      setCallError('Live call audio processing is not supported in this browser.');
      return false;
    }

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const src = ctx.createMediaStreamSource(stream);
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 160;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 4200;

      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      src.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      callStreamRef.current = stream;
      callCtxRef.current = ctx;
      callProcRef.current = processor;
      isCallActiveRef.current = true;
      setIsCallActive(true);
      setIsCallMicMuted(false);
      isCallMicMutedRef.current = false;
      setIsCallSpeechDetected(false);
      ensureRemoteAnchor();

      const preRoll = [];
      const maxPreRollFrames = Math.max(2, Math.ceil((ctx.sampleRate * 0.35) / 2048));
      let capturing = false;
      let capturedChunks = [];
      let speechMs = 0;
      let silenceMs = 0;
      let onsetMs = 0;

      processor.onaudioprocess = (ev) => {
        if (!isCallActiveRef.current) return;
        const input = ev.inputBuffer.getChannelData(0);
        const frame = new Float32Array(input.length);
        frame.set(input);
        const frameMs = (frame.length / ctx.sampleRate) * 1000;

        if (isCallMicMutedRef.current) {
          capturing = false;
          capturedChunks = [];
          onsetMs = 0;
          silenceMs = 0;
          setIsCallSpeechDetected(false);
          micLevelRef.current = 0;
          return;
        }

        let sumSq = 0;
        for (let i = 0; i < frame.length; i += 1) sumSq += frame[i] * frame[i];
        const rms = Math.sqrt(sumSq / frame.length);
        micLevelRef.current = Math.min(100, Math.round(rms * 420));

        const speakingNow = isSpeakingRef.current;
        const startThresh = speakingNow ? 0.075 : 0.036;
        const keepThresh = 0.024;

        if (!capturing) {
          preRoll.push(frame);
          if (preRoll.length > maxPreRollFrames) preRoll.shift();

          if (!inFlightTurnRef.current && rms >= startThresh) {
            onsetMs += frameMs;
            if (onsetMs >= (speakingNow ? 210 : 140)) {
              if (speakingNow) {
                activeTurnIdRef.current += 1;
                interruptSpeech();
                onInterruptRef.current?.();
              }
              capturing = true;
              capturedChunks = [...preRoll];
              preRoll.length = 0;
              speechMs = onsetMs;
              silenceMs = 0;
              onsetMs = 0;
              setIsCallSpeechDetected(true);
            }
          } else {
            onsetMs = 0;
          }
          return;
        }

        capturedChunks.push(frame);
        speechMs += frameMs;
        if (rms >= keepThresh) {
          silenceMs = 0;
        } else {
          silenceMs += frameMs;
        }

        if ((silenceMs >= 950 && speechMs >= 420) || speechMs >= 14000) {
          const finalChunks = capturedChunks;
          capturing = false;
          capturedChunks = [];
          speechMs = 0;
          silenceMs = 0;
          setIsCallSpeechDetected(false);

          const wavBlob = encodeFloat32Wav(finalChunks, ctx.sampleRate);
          sendRecordedAudioTurn(wavBlob);
        }
      };

      return true;
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      setCallError(`Live call error: ${err.message}`);
      return false;
    }
  }, [ensureRemoteAnchor, interruptSpeech, requestMicPermission, sendRecordedAudioTurn]);

  const toggleCallMicMute = useCallback(() => {
    setIsCallMicMuted((prev) => {
      const next = !prev;
      isCallMicMutedRef.current = next;
      return next;
    });
  }, []);

  const startRecording = useCallback(async () => {
    if (isRecordingRef.current || startingMicRef.current) return false;
    if (isCallActiveRef.current) endCall();
    // Supersede any in-flight AI reply or active speech immediately when user starts speaking
    activeTurnIdRef.current += 1;
    interruptSpeech();
    onInterruptRef.current?.();

    startingMicRef.current = true;
    cancelSendRef.current = false;
    setCallError('');

    // Gesture-unlock output audio element synchronously
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.dataset.unlocked = '1';

    const stream = await requestMicPermission();
    startingMicRef.current = false;
    if (!stream) return false;

    // If user cancelled or released before mic finished opening, clean up right away
    if (cancelSendRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }

    micStreamRef.current = stream;

    // Clean vocal-band filter (160Hz-4200Hz) + live volume meter
    let recordTargetStream = stream;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const src = ctx.createMediaStreamSource(stream);
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 160;
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 4200;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const cleanDest = ctx.createMediaStreamDestination();

        src.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(analyser);
        lowpass.connect(cleanDest);

        micCtxRef.current = ctx;
        recordTargetStream = cleanDest.stream;

        const buf = new Uint8Array(analyser.fftSize);
        const startedAt = Date.now();
        meterTimerRef.current = setInterval(() => {
          analyser.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i += 1) {
            const norm = (buf[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          micLevelRef.current = Math.min(100, Math.round(rms * 420));
          setRecordingSeconds(Math.floor((Date.now() - startedAt) / 1000));
        }, 70);
      }
    } catch {
      recordTargetStream = stream;
    }

    try {
      const mimeType =
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const rec = mimeType
        ? new MediaRecorder(recordTargetStream, { mimeType })
        : new MediaRecorder(recordTargetStream);
      recordChunksRef.current = [];

      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordChunksRef.current.push(e.data);
      };

      rec.onstop = async () => {
        const chunks = recordChunksRef.current;
        const wasCancelled = cancelSendRef.current;
        recordChunksRef.current = [];
        recorderRef.current = null;
        cancelSendRef.current = false;
        isRecordingRef.current = false;
        setIsRecording(false);
        cleanupMicResources();

        if (wasCancelled || chunks.length === 0) return;
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        await sendRecordedAudioTurn(blob);
      };

      rec.start(100);
      recorderRef.current = rec;
      isRecordingRef.current = true;
      setIsRecording(true);
      setRecordingSeconds(0);
      if (!isMutedRef.current) playMicCueTone('start');
      ensureRemoteAnchor();
      return true;
    } catch (err) {
      cleanupMicResources();
      setCallError(`Recording error: ${err.message}`);
      return false;
    }
  }, [cleanupMicResources, endCall, ensureRemoteAnchor, interruptSpeech, requestMicPermission, sendRecordedAudioTurn]);

  const stopAndSendRecording = useCallback(() => {
    cancelSendRef.current = false;
    if (startingMicRef.current) {
      // Stop cleanly if released before hardware mic warmup completed
      cancelSendRef.current = true;
      ensureRemoteAnchor();
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        if (!isMutedRef.current) playMicCueTone('stop');
        recorderRef.current.stop();
      } catch {
        recorderRef.current = null;
        isRecordingRef.current = false;
        setIsRecording(false);
        cleanupMicResources();
      }
    } else {
      isRecordingRef.current = false;
      setIsRecording(false);
      cleanupMicResources();
    }
    ensureRemoteAnchor();
  }, [cleanupMicResources, ensureRemoteAnchor]);

  const cancelRecording = useCallback(() => {
    cancelSendRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        if (!isMutedRef.current) playMicCueTone('cancel');
        recorderRef.current.stop();
      } catch {
        recorderRef.current = null;
      }
    }
    isRecordingRef.current = false;
    setIsRecording(false);
    cleanupMicResources();
    ensureRemoteAnchor();
  }, [cleanupMicResources, ensureRemoteAnchor]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (next) interruptSpeech();
      return next;
    });
  }, [interruptSpeech]);

  const toggleRemoteControl = useCallback(() => {
    setRemoteControlEnabled((prev) => {
      const next = !prev;
      remoteControlRef.current = next;
      try {
        localStorage.setItem(REMOTE_CONTROL_KEY, String(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  /**
   * Single idempotent toggle for Bluetooth/wired earphone buttons & keyboard hotkeys:
   * - Recording -> Stop & Send
   * - Idle or AI Speaking -> Interrupt (if speaking) & Start Mic Recording
   */
  const triggerRemoteSpeakToggle = useCallback(() => {
    const now = Date.now();
    if (now - lastRemoteTriggerAtRef.current < 350) return;
    lastRemoteTriggerAtRef.current = now;

    if (isRecordingRef.current || startingMicRef.current) {
      stopAndSendRecording();
    } else {
      onRemoteOpenSpeakRef.current?.();
      startRecording();
    }
  }, [startRecording, stopAndSendRecording]);

  // Keep OS / Bluetooth AVRCP MediaSession handlers synchronized when Remote Mode is active
  useEffect(() => {
    ensureRemoteAnchor();
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return undefined;

    if (!remoteControlEnabled) {
      for (const action of ['play', 'pause', 'nexttrack', 'previoustrack', 'stop']) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // ignore unsupported action
        }
      }
      return undefined;
    }

    try {
      if (typeof window !== 'undefined' && 'MediaMetadata' in window) {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: `${companionName} · Hands-free Talk`,
          artist: 'Earphone Button = Start / Send Voice',
          album: 'AI Anime Friend',
        });
      }
    } catch {
      // ignore metadata failure
    }

    const onMediaToggle = () => {
      triggerRemoteSpeakToggle();
    };
    const onMediaStop = () => {
      if (isRecordingRef.current) cancelRecording();
      else {
        interruptSpeech();
        onInterruptRef.current?.();
      }
    };

    const actionMap = [
      ['play', onMediaToggle],
      ['pause', onMediaToggle],
      ['nexttrack', onMediaToggle],
      ['previoustrack', onMediaToggle],
      ['stop', onMediaStop],
    ];
    for (const [action, handler] of actionMap) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // ignore unsupported browser action
      }
    }

    return () => {
      for (const [action] of actionMap) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
    };
  }, [
    remoteControlEnabled,
    companionName,
    isRecording,
    isSpeaking,
    ensureRemoteAnchor,
    triggerRemoteSpeakToggle,
    cancelRecording,
    interruptSpeech,
  ]);

  useEffect(() => {
    return () => {
      endCall();
      cancelRecording();
      interruptSpeech();
    };
  }, [endCall, cancelRecording, interruptSpeech]);

  return {
    isRecording,
    recordingSeconds,
    isSpeaking,
    isMuted,
    isCallActive,
    isCallMicMuted,
    isCallSpeechDetected,
    remoteControlEnabled,
    lastHeard,
    micLevelRef,
    micPermission,
    callError,
    clearCallError: () => setCallError(''),
    audioDevices,
    selectedDeviceId,
    setSelectedDeviceId,
    visemeRef,
    startRecording,
    stopAndSendRecording,
    cancelRecording,
    startCall,
    endCall,
    toggleCallMicMute,
    speak,
    interruptSpeech,
    toggleMute,
    toggleRemoteControl,
    triggerRemoteSpeakToggle,
    requestMicPermission,
  };
}
