import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { getDb } from '../db/database.js';
import { SERVER_ROOT } from '../config/env.js';
import { HttpError, optionalString, requireNonEmptyString } from '../middleware/validate.js';

const uploadDir = path.join(SERVER_ROOT, 'uploads', 'characters');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!/\.(png|jpg|jpeg|webp)$/i.test(file.originalname)) {
      cb(new HttpError(400, 'Only PNG, JPG, or WEBP character portrait images are allowed'));
      return;
    }
    cb(null, true);
  },
});

const router = Router();

function formatCharacter(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type,
    imageUrl: row.vrm_url,
    appearance: (() => {
      try {
        return JSON.parse(row.appearance_json || '{}');
      } catch {
        return {};
      }
    })(),
    personalityPrompt: row.personality_prompt,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
  };
}

router.get('/', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM characters ORDER BY is_default DESC, created_at ASC').all();
  res.json({ characters: rows.map(formatCharacter) });
});

router.patch('/:id/appearance', (req, res, next) => {
  try {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
    if (!existing) {
      throw new HttpError(404, 'Character not found');
    }
    const currentAppearance = JSON.parse(existing.appearance_json || '{}');
    const nextAppearance = { ...currentAppearance, ...(req.body?.appearance || {}) };
    const nextName = optionalString(req.body?.name, 50) || existing.name;
    const nextPrompt = optionalString(req.body?.personalityPrompt, 600) || existing.personality_prompt;

    db.prepare(
      'UPDATE characters SET name = ?, appearance_json = ?, personality_prompt = ? WHERE id = ?'
    ).run(nextName, JSON.stringify(nextAppearance), nextPrompt, req.params.id);

    const updated = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
    res.json({ character: formatCharacter(updated) });
  } catch (err) {
    next(err);
  }
});

router.post('/upload', upload.single('image'), (req, res, next) => {
  try {
    if (!req.file) {
      throw new HttpError(400, 'Please attach a portrait image in the "image" field');
    }
    const db = getDb();
    const name = requireNonEmptyString(
      req.body?.name || req.file.originalname.replace(/\.[^.]+$/, ''),
      'name',
      50
    );
    const description =
      optionalString(req.body?.description, 240) || 'Custom uploaded 2D anime companion';
    const personalityPrompt =
      optionalString(req.body?.personalityPrompt, 600) ||
      `You are ${name}, a friendly, expressive, and caring anime companion.`;

    const id = `char-${randomUUID().slice(0, 8)}`;
    const imageUrl = `/uploads/characters/${req.file.filename}`;

    db.prepare(`
      INSERT INTO characters (id, name, description, type, vrm_url, appearance_json, personality_prompt, is_default)
      VALUES (?, ?, ?, '2d', ?, '{}', ?, 0)
    `).run(id, name, description, imageUrl, personalityPrompt);

    const created = db.prepare('SELECT * FROM characters WHERE id = ?').get(id);
    res.status(201).json({ character: formatCharacter(created) });
  } catch (err) {
    next(err);
  }
});

router.post('/image-url', (req, res, next) => {
  try {
    const db = getDb();
    const name = requireNonEmptyString(req.body?.name, 'name', 50);
    const imageUrl = requireNonEmptyString(req.body?.imageUrl, 'imageUrl', 500);
    if (!/^https?:\/\/|^\/(uploads|characters)\//i.test(imageUrl)) {
      throw new HttpError(400, 'imageUrl must be a valid http(s) or local portrait URL');
    }
    const description = optionalString(req.body?.description, 240) || 'Custom 2D anime portrait';
    const id = `char-${randomUUID().slice(0, 8)}`;

    db.prepare(`
      INSERT INTO characters (id, name, description, type, vrm_url, appearance_json, personality_prompt, is_default)
      VALUES (?, ?, ?, '2d', ?, '{}', ?, 0)
    `).run(
      id,
      name,
      description,
      imageUrl,
      `You are ${name}, a friendly and expressive anime companion.`
    );

    const created = db.prepare('SELECT * FROM characters WHERE id = ?').get(id);
    res.status(201).json({ character: formatCharacter(created) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
    if (!existing) {
      throw new HttpError(404, 'Character not found');
    }
    if (existing.is_default) {
      throw new HttpError(400, 'Built-in characters cannot be deleted');
    }

    if (existing.vrm_url && existing.vrm_url.startsWith('/uploads/characters/')) {
      const filePath = path.join(SERVER_ROOT, existing.vrm_url);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    db.prepare('DELETE FROM characters WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
