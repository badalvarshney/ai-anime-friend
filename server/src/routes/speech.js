import { Router } from 'express';
import multer from 'multer';
import {
  buildVisemeTimeline,
  CHARACTER_VOICE_PROFILES,
  synthesizeUnifiedSpeech,
  transcribeAudioBuffer,
  UNIFIED_VOICE,
} from '../services/speechService.js';
import { detectLanguage } from '../services/memoryService.js';
import { HttpError, optionalString, requireNonEmptyString } from '../middleware/validate.js';

const router = Router();
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/voices', (_req, res) => {
  res.json({ voices: [UNIFIED_VOICE], characterVoices: CHARACTER_VOICE_PROFILES });
});

router.post('/stt', audioUpload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      throw new HttpError(400, 'Please attach an audio recording in the "audio" field');
    }
    const language = optionalString(req.body?.language, 20) || 'auto';
    const result = await transcribeAudioBuffer({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype || 'audio/webm',
      language,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/tts', async (req, res, next) => {
  try {
    const text = requireNonEmptyString(req.body?.text, 'text', 4000);
    const characterId = optionalString(req.body?.characterId, 80) || undefined;
    const { buffer, voiceUsed, providerUsed, contentType } = await synthesizeUnifiedSpeech({
      text,
      characterId,
    });

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Voice-Used', voiceUsed);
    res.setHeader('X-TTS-Provider', providerUsed);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.post('/visemes', (req, res, next) => {
  try {
    const text = requireNonEmptyString(req.body?.text, 'text', 4000);
    const rate = Number(req.body?.rate || 1.0);
    const timeline = buildVisemeTimeline(text, rate);
    res.json(timeline);
  } catch (err) {
    next(err);
  }
});

router.post('/detect-language', (req, res, next) => {
  try {
    const text = requireNonEmptyString(req.body?.text, 'text', 4000);
    res.json({ language: detectLanguage(text) });
  } catch (err) {
    next(err);
  }
});

export default router;
