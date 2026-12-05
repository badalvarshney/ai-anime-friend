import { Router } from 'express';
import multer from 'multer';
import {
  clearAllConversations,
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
} from '../services/conversationService.js';
import { generateCallGreeting, processChatTurn, processVoiceTurn } from '../services/aiService.js';
import { HttpError, optionalString, requireNonEmptyString } from '../middleware/validate.js';

const router = Router();
const voiceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/conversations', (req, res) => {
  res.json({ conversations: listConversations(req.userId) });
});

router.post('/conversations', (req, res) => {
  const title = optionalString(req.body?.title, 100) || 'New Chat';
  const conversation = createConversation(title, req.userId);
  res.status(201).json({ conversation });
});

router.get('/conversations/:id', (req, res, next) => {
  try {
    const conv = getConversation(req.params.id, req.userId);
    if (!conv) {
      throw new HttpError(404, 'Conversation not found');
    }
    res.json({ conversation: conv });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations/:id', (req, res, next) => {
  try {
    const deleted = deleteConversation(req.params.id, req.userId);
    if (!deleted) {
      throw new HttpError(404, 'Conversation not found');
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations', (req, res) => {
  clearAllConversations(req.userId);
  res.json({ cleared: true });
});

router.post('/call/greet', async (req, res, next) => {
  try {
    const conversationId = optionalString(req.body?.conversationId, 100) || 'default';
    const languageOverride = optionalString(req.body?.language, 20) || 'auto';
    const includeAudio = Boolean(req.body?.includeAudio);
    const result = await generateCallGreeting({
      conversationId,
      languageOverride,
      includeAudio,
      userId: req.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/call/voice-turn', voiceUpload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      throw new HttpError(400, 'Please attach an audio recording in the "audio" field');
    }
    const conversationId = optionalString(req.body?.conversationId, 100) || 'default';
    const languageOverride = optionalString(req.body?.language, 20) || 'auto';
    const includeAudio = req.body?.includeAudio !== 'false';
    const result = await processVoiceTurn({
      audioBuffer: req.file.buffer,
      mimeType: req.file.mimetype || 'audio/webm',
      conversationId,
      languageOverride,
      includeAudio,
      userId: req.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/chat', async (req, res, next) => {
  try {
    const message = requireNonEmptyString(req.body?.message, 'message', 4000);
    const conversationId = optionalString(req.body?.conversationId, 100) || 'default';
    const languageOverride = optionalString(req.body?.language, 20) || 'auto';
    const includeAudio = Boolean(req.body?.includeAudio);

    const result = await processChatTurn({
      conversationId,
      message,
      languageOverride,
      includeAudio,
      userId: req.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
