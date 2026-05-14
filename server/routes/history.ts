import { Router } from 'express';
import { listSnapshots, listSyncLogs } from '../db';

export const historyRouter = Router();

historyRouter.get('/snapshots', (req, res) => {
  const accountId = req.query.account_id ? Number(req.query.account_id) : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : undefined;
  const snapshots = listSnapshots({ accountId, limit });
  res.json({ snapshots });
});

historyRouter.get('/logs', (req, res) => {
  const accountId = req.query.account_id ? Number(req.query.account_id) : undefined;
  const logs = listSyncLogs(accountId);
  res.json({ logs });
});
