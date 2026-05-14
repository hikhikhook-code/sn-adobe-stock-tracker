import { Router } from 'express';
import {
  createAccount,
  deleteAccount,
  getAccount,
  latestSnapshotForAccount,
  listAccounts,
  updateAccount,
  type LoginMethod,
} from '../db';
import { deleteAccountProfile, importCookiesIntoProfile, openAccountBrowser } from '../sync/browser';
import { parseCookies, type CookieFormat } from '../sync/cookies';
import { logger } from '../logger';

export const accountsRouter = Router();

function asStringOrNull(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t : null;
}

function isLoginMethod(v: unknown): v is LoginMethod {
  return v === 'browser' || v === 'cookies';
}

accountsRouter.get('/', (_req, res) => {
  const accounts = listAccounts().map((a) => {
    const snapshot = latestSnapshotForAccount(a.id);
    return {
      ...a,
      latest_snapshot: snapshot ?? null,
    };
  });
  res.json({ accounts });
});

accountsRouter.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  const account = getAccount(id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  const snapshot = latestSnapshotForAccount(id);
  return res.json({ account: { ...account, latest_snapshot: snapshot ?? null } });
});

accountsRouter.post('/', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const label = asStringOrNull(body.label);
  if (!label) {
    return res.status(400).json({ error: 'Account label is required.' });
  }
  if (!isLoginMethod(body.login_method)) {
    return res.status(400).json({ error: 'login_method must be "browser" or "cookies".' });
  }
  const account = createAccount({
    label,
    contributor_name: asStringOrNull(body.contributor_name),
    email_hint: asStringOrNull(body.email_hint),
    login_method: body.login_method,
    notes: asStringOrNull(body.notes),
  });
  return res.status(201).json({ account: { ...account, latest_snapshot: null } });
});

accountsRouter.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!getAccount(id)) return res.status(404).json({ error: 'Account not found' });
  const body = req.body as Record<string, unknown>;
  const patch: Parameters<typeof updateAccount>[1] = {};
  if (typeof body.label === 'string') {
    const v = body.label.trim();
    if (!v) return res.status(400).json({ error: 'Label cannot be empty.' });
    patch.label = v;
  }
  if (body.contributor_name !== undefined) patch.contributor_name = asStringOrNull(body.contributor_name);
  if (body.email_hint !== undefined) patch.email_hint = asStringOrNull(body.email_hint);
  if (body.notes !== undefined) patch.notes = asStringOrNull(body.notes);
  if (body.login_method !== undefined) {
    if (!isLoginMethod(body.login_method)) {
      return res.status(400).json({ error: 'login_method must be "browser" or "cookies".' });
    }
    patch.login_method = body.login_method;
  }
  if (body.last_upload_at !== undefined) {
    const raw = body.last_upload_at;
    if (raw === null || raw === '') {
      patch.last_upload_at = null;
    } else if (typeof raw === 'string') {
      const t = raw.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) {
        return res.status(400).json({ error: 'last_upload_at must be an ISO date (YYYY-MM-DD).' });
      }
      patch.last_upload_at = t;
    } else {
      return res.status(400).json({ error: 'last_upload_at must be a string or null.' });
    }
  }
  const account = updateAccount(id, patch);
  const snapshot = latestSnapshotForAccount(id);
  return res.json({ account: { ...account, latest_snapshot: snapshot ?? null } });
});

accountsRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!getAccount(id)) return res.status(404).json({ error: 'Account not found' });
  await deleteAccountProfile(id);
  deleteAccount(id);
  return res.status(204).end();
});

accountsRouter.post('/:id/session/clear', async (req, res) => {
  const id = Number(req.params.id);
  if (!getAccount(id)) return res.status(404).json({ error: 'Account not found' });
  await deleteAccountProfile(id);
  updateAccount(id, { status: 'Need Login', profile_path: null });
  return res.json({ ok: true });
});

accountsRouter.post('/:id/open-browser', async (req, res) => {
  const id = Number(req.params.id);
  const account = getAccount(id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  try {
    const session = await openAccountBrowser(id, { headless: false });
    updateAccount(id, { profile_path: session.profileDir });
    // Don't close the context immediately — let the user finish logging in.
    // We schedule a close after 10 minutes so we don't leak processes.
    setTimeout(() => {
      session.close().catch((err) => logger.warn('delayed close failed', { err: (err as Error).message }));
    }, 10 * 60 * 1000);
    return res.json({ ok: true, profile_path: session.profileDir });
  } catch (err) {
    logger.error('Failed to open browser', { accountId: id, err: (err as Error).message });
    return res.status(500).json({ error: (err as Error).message });
  }
});

accountsRouter.post('/:id/cookies/import', async (req, res) => {
  const id = Number(req.params.id);
  const account = getAccount(id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  const body = req.body as Record<string, unknown>;
  if (body.acknowledged !== true) {
    return res.status(400).json({
      error: 'Confirmation checkbox required: cookies are stored locally only.',
    });
  }
  const format: CookieFormat = body.format === 'json' ? 'json' : 'raw';
  const input = typeof body.input === 'string' ? body.input : '';
  if (!input.trim()) {
    return res.status(400).json({ error: 'Cookie input is empty.' });
  }
  const targetDomain = typeof body.target_domain === 'string' ? body.target_domain : 'adobe.com';
  let parsed;
  try {
    parsed = parseCookies(input, format, targetDomain);
  } catch (err) {
    return res.status(400).json({ error: (err as Error).message });
  }
  if (parsed.count === 0) {
    return res.status(400).json({ error: 'No valid cookies could be parsed from the input.' });
  }
  try {
    await importCookiesIntoProfile(id, parsed.cookies);
  } catch (err) {
    logger.error('Cookie import failed', { accountId: id, err: (err as Error).message });
    return res.status(500).json({ error: 'Cookie import failed.' });
  }
  updateAccount(id, {
    login_method: 'cookies',
    status: 'Unknown',
    profile_path: null, // will be (re)set on next browser open
  });
  return res.json({
    ok: true,
    message: 'Cookies imported locally',
    count: parsed.count,
  });
});
