import { Router } from 'express';
import {
  clearAllMemories,
  deleteMemoryById,
  listMemories,
  upsertMemory,
} from '../services/memoryService.js';
import { HttpError, optionalString, requireNonEmptyString } from '../middleware/validate.js';

const router = Router();

router.get('/', (req, res) => {
  res.json({ memories: listMemories(req.userId) });
});

router.post('/', (req, res, next) => {
  try {
    const key = requireNonEmptyString(req.body?.key, 'key', 100);
    const value = requireNonEmptyString(req.body?.value, 'value', 500);
    const category = optionalString(req.body?.category, 40) || 'fact';
    const importance = Number(req.body?.importance || 6);
    const memory = upsertMemory({ category, key, value, importance, userId: req.userId });
    res.status(201).json({ memory });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res, next) => {
  try {
    const deleted = deleteMemoryById(req.params.id, req.userId);
    if (!deleted) {
      throw new HttpError(404, 'Memory not found');
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/', (req, res) => {
  clearAllMemories(req.userId);
  res.json({ cleared: true });
});

export default router;
