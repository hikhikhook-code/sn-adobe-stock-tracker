import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getSetting, listAccounts, listSettings, setSetting } from '../db';
import { getDefaultDataDir, getProfilesDir, getDbPath } from '../paths';
import { deleteAccountProfile } from '../sync/browser';
import { logger } from '../logger';

export const settingsRouter = Router();

settingsRouter.get('/', (_req, res) => {
  res.json({
    settings: listSettings(),
    paths: {
      data_dir: getDefaultDataDir(),
      profiles_dir: getProfilesDir(),
      db_path: getDbPath(),
    },
    sync_delay_ms: Number(getSetting('sync_delay_ms') ?? '2000'),
    upload_threshold_days: Number(getSetting('upload_threshold_days') ?? '7'),
  });
});

settingsRouter.put('/sync_delay_ms', (req, res) => {
  const body = req.body as { value?: unknown };
  const n = Number(body.value);
  if (!Number.isFinite(n) || n < 0 || n > 60_000) {
    return res.status(400).json({ error: 'sync_delay_ms must be between 0 and 60000.' });
  }
  setSetting('sync_delay_ms', String(Math.floor(n)));
  return res.json({ ok: true });
});

settingsRouter.put('/upload_threshold_days', (req, res) => {
  const body = req.body as { value?: unknown };
  const n = Number(body.value);
  if (!Number.isFinite(n) || n < 1 || n > 365) {
    return res.status(400).json({ error: 'upload_threshold_days must be between 1 and 365.' });
  }
  setSetting('upload_threshold_days', String(Math.floor(n)));
  return res.json({ ok: true });
});

settingsRouter.post('/sessions/clear-all', async (_req, res) => {
  const accounts = listAccounts();
  for (const a of accounts) {
    // eslint-disable-next-line no-await-in-loop
    await deleteAccountProfile(a.id);
  }
  return res.json({ ok: true, cleared: accounts.length });
});

settingsRouter.get('/backup.db', async (_req, res) => {
  const dbPath = getDbPath();
  try {
    await fs.access(dbPath);
  } catch {
    return res.status(404).json({ error: 'Database file does not exist yet.' });
  }
  res.setHeader('Content-Type', 'application/x-sqlite3');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${path.basename(dbPath)}"`,
  );
  try {
    const data = await fs.readFile(dbPath);
    return res.send(data);
  } catch (err) {
    logger.error('Failed to read DB for backup', { err: (err as Error).message });
    return res.status(500).json({ error: 'Failed to read database file.' });
  }
});
