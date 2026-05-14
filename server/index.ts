import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { accountsRouter } from './routes/accounts';
import { syncRouter } from './routes/sync';
import { historyRouter } from './routes/history';
import { exportRouter } from './routes/export';
import { settingsRouter } from './routes/settings';
import { logger } from './logger';
import { getDb } from './db';
import { getDefaultDataDir } from './paths';

const HOST = '127.0.0.1';
const DEFAULT_PORT = Number(process.env.PORT ?? 5175);

/**
 * Express app for the local tracker. Always binds to loopback. Even though
 * everything is local, we still strip Cookie/Authorization headers from logs
 * via our redacting logger and refuse to dump request bodies that look like
 * cookie blobs.
 */
export function createApp(): express.Express {
  const app = express();
  app.use(cors({ origin: ['http://127.0.0.1:5174', 'http://localhost:5174'] }));
  app.use(express.json({ limit: '2mb' }));

  app.use((req, _res, next) => {
    if (req.path.startsWith('/api')) {
      logger.info(`${req.method} ${req.path}`);
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, data_dir: getDefaultDataDir() });
  });

  app.use('/api/accounts', accountsRouter);
  app.use('/api/sync', syncRouter);
  app.use('/api/history', historyRouter);
  app.use('/api/export', exportRouter);
  app.use('/api/settings', settingsRouter);

  // Serve the built React app if present (production mode).
  const clientDir = path.resolve(__dirname, '../client');
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('Unhandled error', { err: err.message });
    res.status(500).json({ error: err.message });
  });

  return app;
}

if (require.main === module) {
  // Force DB init eagerly so we fail fast on schema problems.
  getDb();

  const app = createApp();
  const server = app.listen(DEFAULT_PORT, HOST, () => {
    logger.info(`SN Adobe Stock Tracker running on http://${HOST}:${DEFAULT_PORT}`);
    logger.info(`Local data directory: ${getDefaultDataDir()}`);
  });

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}
