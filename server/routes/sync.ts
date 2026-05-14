import { Router } from 'express';
import {
  finishSyncLog,
  getAccount,
  insertSnapshot,
  listAccounts,
  startSyncLog,
  updateAccount,
  type AccountRow,
  type LoginStatus,
} from '../db';
import { openAccountBrowser } from '../sync/browser';
import { scrapeContributorDashboard, summarizeForLog } from '../sync/scraper';
import { logger } from '../logger';

export const syncRouter = Router();

interface SyncOutcome {
  account_id: number;
  status: LoginStatus;
  message: string;
  snapshot_id: number | null;
}

async function syncOne(account: AccountRow): Promise<SyncOutcome> {
  const log = startSyncLog(account.id, `Sync started for ${account.label}`);
  let outcome: SyncOutcome = {
    account_id: account.id,
    status: 'Sync Failed',
    message: 'Unknown error',
    snapshot_id: null,
  };
  try {
    const session = await openAccountBrowser(account.id, { headless: true });
    updateAccount(account.id, { profile_path: session.profileDir });
    try {
      const result = await scrapeContributorDashboard(session.context);
      let snapshotId: number | null = null;
      if (result.metrics) {
        const snap = insertSnapshot({
          account_id: account.id,
          portfolio_count: result.metrics.portfolio_count,
          pending_count: result.metrics.pending_count,
          approved_count: result.metrics.approved_count,
          rejected_count: result.metrics.rejected_count,
          balance: result.metrics.balance,
          earnings: result.metrics.earnings,
          downloads: result.metrics.downloads,
          detected_limit: result.metrics.detected_limit,
          remaining_limit: result.metrics.remaining_limit,
          last_upload_at: result.metrics.last_upload_at,
          // Persist only a compact JSON summary, NOT the page text (which may
          // contain cookie-derived UI). The PRD allows raw_snapshot_json but
          // we deliberately keep it scrubbed of any session-sensitive data.
          raw_snapshot_json: JSON.stringify({
            portfolio_count: result.metrics.portfolio_count,
            pending_count: result.metrics.pending_count,
            approved_count: result.metrics.approved_count,
            rejected_count: result.metrics.rejected_count,
            balance: result.metrics.balance,
            earnings: result.metrics.earnings,
            downloads: result.metrics.downloads,
            detected_limit: result.metrics.detected_limit,
            remaining_limit: result.metrics.remaining_limit,
            last_upload_at: result.metrics.last_upload_at,
            contributor_name: result.metrics.contributor_name,
          }),
        });
        snapshotId = snap.id;
      }
      // Only overwrite the account-level last_upload_at if the scraper actually
      // found one. Otherwise keep whatever the user may have set manually.
      const detectedUpload = result.metrics?.last_upload_at ?? null;
      updateAccount(account.id, {
        status: result.status,
        contributor_name: result.metrics?.contributor_name ?? account.contributor_name,
        last_sync_at: new Date().toISOString(),
        ...(detectedUpload ? { last_upload_at: detectedUpload } : {}),
      });
      outcome = {
        account_id: account.id,
        status: result.status,
        message: `${result.message} (${summarizeForLog(result.metrics)})`,
        snapshot_id: snapshotId,
      };
    } finally {
      await session.close();
    }
  } catch (err) {
    const msg = (err as Error).message;
    logger.error('Sync error', { accountId: account.id, err: msg });
    updateAccount(account.id, {
      status: 'Sync Failed',
      last_sync_at: new Date().toISOString(),
    });
    outcome = {
      account_id: account.id,
      status: 'Sync Failed',
      message: msg,
      snapshot_id: null,
    };
  } finally {
    finishSyncLog(log.id, outcome.status, outcome.message);
  }
  return outcome;
}

syncRouter.post('/account/:id', async (req, res) => {
  const id = Number(req.params.id);
  const account = getAccount(id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  const result = await syncOne(account);
  return res.json({ result });
});

syncRouter.post('/all', async (req, res) => {
  const body = (req.body ?? {}) as { delay_ms?: number };
  const delayMs = clampDelay(body.delay_ms);
  const accounts = listAccounts();
  const results: SyncOutcome[] = [];
  for (let i = 0; i < accounts.length; i += 1) {
    const account = accounts[i];
    // eslint-disable-next-line no-await-in-loop
    const r = await syncOne(account);
    results.push(r);
    if (i < accounts.length - 1 && delayMs > 0) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(delayMs);
    }
  }
  return res.json({ results });
});

function clampDelay(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) return 2000;
  return Math.min(Math.floor(n), 60_000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
