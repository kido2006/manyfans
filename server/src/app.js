import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import apiRoutes from './routes/index.js';
import { AppError } from './utils/errors.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const explicitOrigins = new Set(
    [
      ...String(config.clientUrl || '')
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean),
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4173',
      'http://127.0.0.1:4000',
    ]
  );

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        const clean = origin.replace(/\/+$/, '');
        if (explicitOrigins.has(clean)) return cb(null, true);
        // Allow Cloudflare Pages production & preview deployments (*.pages.dev)
        if (
          process.env.ALLOW_PAGES_DEV !== 'false' &&
          /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(clean)
        ) {
          return cb(null, true);
        }
        if (
          process.env.ALLOW_PAGES_DEV !== 'false' &&
          /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.pages\.dev$/i.test(clean)
        ) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve uploaded return-evidence files
  app.use('/uploads', express.static(config.uploadsDir));

  // REST API routes
  app.use('/api', apiRoutes);

  // Serve built React SPA if present (production single-container or local preview)
  if (fs.existsSync(path.join(config.clientDistDir, 'index.html'))) {
    app.use(express.static(config.clientDistDir));
    app.get(/^(?!\/api\/|\/uploads\/).*/, (_req, res) => {
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  }

  // Error handler
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: err.message,
        code: err.code,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
    }
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Evidence file exceeds the 10 MB size limit.', code: 'FILE_TOO_LARGE' });
    }
    if (err?.message?.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ error: 'A record with this unique identifier already exists.', code: 'CONFLICT' });
    }
    if (err?.message?.includes('CHECK constraint failed')) {
      return res.status(400).json({ error: 'Submitted data violates a database integrity rule.', code: 'CHECK_FAILED' });
    }
    console.error('[API Error]', err);
    res.status(500).json({ error: 'An unexpected server error occurred.', code: 'INTERNAL_ERROR' });
  });

  return app;
}
