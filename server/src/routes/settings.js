import { Router } from 'express';
import {
  getAllSettings,
  saveProviderApiKey,
  updateSettings,
} from '../services/settingsService.js';
import { HttpError, optionalString } from '../middleware/validate.js';

const router = Router();

router.get('/', (req, res) => {
  res.json({ settings: getAllSettings(req.userId) });
});

router.put('/', (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object') {
      throw new HttpError(400, 'Settings payload must be a JSON object');
    }
    const updated = updateSettings(req.body, req.userId);
    res.json({ settings: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/api-key', (req, res, next) => {
  try {
    const provider = optionalString(req.body?.provider, 30) || 'gemini';
    const apiKey = optionalString(req.body?.apiKey, 400);

    if (!apiKey) {
      throw new HttpError(400, 'Gemini API key cannot be empty');
    }

    const updated = saveProviderApiKey({ provider, apiKey });
    res.json({ settings: updated, saved: true });
  } catch (err) {
    next(err);
  }
});

export default router;
