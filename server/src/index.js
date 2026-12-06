import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { getConfig, SERVER_ROOT } from './config/env.js';
import {
  getReleaseManifest,
  RELEASE_DIR,
  SAFE_INSTALLER_NAME_RE,
} from './config/releases.js';
import { closeDatabase, initDatabase } from './db/database.js';
import { attachAuthUser } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import chatRoutes from './routes/chat.js';
import memoryRoutes from './routes/memory.js';
import settingsRoutes from './routes/settings.js';
import characterRoutes from './routes/characters.js';
import speechRoutes from './routes/speech.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

function isAllowedCorsOrigin(origin, configuredOrigin) {
  if (!origin) return true; // curl, native clients, same-origin
  if (configuredOrigin === '*') return true;

  const extraOrigins = String(configuredOrigin || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (extraOrigins.includes(origin)) return true;

  // Local dev, Electron loopback HTTP renderer, and Vercel preview deployments
  if (
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)
  ) {
    return true;
  }
  return false;
}

export function createApp() {
  initDatabase();
  const config = getConfig();
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        callback(null, isAllowedCorsOrigin(origin, config.clientOrigin));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  const uploadsDir = path.join(SERVER_ROOT, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use('/uploads', express.static(uploadsDir));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ai-anime-friend-server',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/downloads', (_req, res) => {
    res.json(getReleaseManifest());
  });

  app.get('/downloads/:filename', (req, res) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!SAFE_INSTALLER_NAME_RE.test(filename)) {
      return res.status(404).json({ error: 'Installer not found' });
    }
    const resolved = path.resolve(RELEASE_DIR, filename);
    if (!resolved.startsWith(`${RELEASE_DIR}${path.sep}`) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Installer not found' });
    }
    return res.download(resolved, filename);
  });

  app.use('/api', attachAuthUser);
  app.use('/api/auth', authRoutes);
  app.use('/api', chatRoutes);
  app.use('/api/memories', memoryRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/characters', characterRoutes);
  app.use('/api/speech', speechRoutes);

  // Serve built frontend in production if present
  const clientDist = path.resolve(SERVER_ROOT, '../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path.startsWith('/uploads') ||
        req.path.startsWith('/downloads')
      ) {
        return next();
      }
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isMainModule) {
  const config = getConfig();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[Server] AI Anime Friend API listening on http://localhost:${config.port}`);
  });

  const shutdown = () => {
    server.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
