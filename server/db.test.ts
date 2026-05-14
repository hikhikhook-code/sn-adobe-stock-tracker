import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAccount,
  deleteAccount,
  finishSyncLog,
  getAccount,
  insertSnapshot,
  latestSnapshotForAccount,
  listAccounts,
  listSnapshots,
  listSyncLogs,
  openInMemoryDb,
  startSyncLog,
  updateAccount,
} from './db';

describe('db', () => {
  it('creates, updates, lists, deletes accounts', () => {
    const db = openInMemoryDb();
    const a1 = createAccount({ label: 'Akun Utama', login_method: 'browser' }, db);
    const a2 = createAccount(
      { label: 'Vector 1', login_method: 'cookies', email_hint: 'v***@gmail.com' },
      db,
    );
    assert.ok(a1.id > 0);
    assert.ok(a2.id > a1.id);

    const all = listAccounts(db);
    assert.equal(all.length, 2);

    const updated = updateAccount(a1.id, { label: 'Renamed', status: 'Logged In' }, db);
    assert.equal(updated?.label, 'Renamed');
    assert.equal(updated?.status, 'Logged In');

    deleteAccount(a2.id, db);
    assert.equal(listAccounts(db).length, 1);
    assert.equal(getAccount(a2.id, db), undefined);
  });

  it('persists snapshots and returns the latest one', () => {
    const db = openInMemoryDb();
    const a = createAccount({ label: 'A', login_method: 'browser' }, db);
    insertSnapshot({ account_id: a.id, portfolio_count: 10, balance: 1 }, db);
    const second = insertSnapshot(
      { account_id: a.id, portfolio_count: 12, balance: 2 },
      db,
    );
    const latest = latestSnapshotForAccount(a.id, db);
    assert.equal(latest?.id, second.id);
    assert.equal(latest?.portfolio_count, 12);
    assert.equal(latest?.balance, 2);

    const all = listSnapshots({ accountId: a.id }, db);
    assert.equal(all.length, 2);
  });

  it('records sync logs', () => {
    const db = openInMemoryDb();
    const a = createAccount({ label: 'A', login_method: 'browser' }, db);
    const log = startSyncLog(a.id, 'started', db);
    finishSyncLog(log.id, 'Logged In', 'done', db);
    const logs = listSyncLogs(a.id, db);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].status, 'Logged In');
    assert.equal(logs[0].message, 'done');
    assert.ok(logs[0].finished_at);
  });

  it('cascades snapshot deletion when an account is removed', () => {
    const db = openInMemoryDb();
    const a = createAccount({ label: 'A', login_method: 'browser' }, db);
    insertSnapshot({ account_id: a.id, portfolio_count: 1 }, db);
    deleteAccount(a.id, db);
    assert.equal(listSnapshots({ accountId: a.id }, db).length, 0);
  });

  it('round-trips last_upload_at on both accounts and snapshots', () => {
    const db = openInMemoryDb();
    const a = createAccount({ label: 'A', login_method: 'browser' }, db);
    const updated = updateAccount(a.id, { last_upload_at: '2026-05-01' }, db);
    assert.equal(updated?.last_upload_at, '2026-05-01');

    const snap = insertSnapshot(
      { account_id: a.id, portfolio_count: 5, last_upload_at: '2026-05-07' },
      db,
    );
    assert.equal(snap.last_upload_at, '2026-05-07');
    const latest = latestSnapshotForAccount(a.id, db);
    assert.equal(latest?.last_upload_at, '2026-05-07');

    // Clearing back to null also works.
    const cleared = updateAccount(a.id, { last_upload_at: null }, db);
    assert.equal(cleared?.last_upload_at, null);
  });
});
