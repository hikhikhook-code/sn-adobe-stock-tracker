import Database from 'better-sqlite3';
import type { Database as DatabaseType } from 'better-sqlite3';
import { getDbPath } from './paths';

export type LoginMethod = 'browser' | 'cookies';

export type LoginStatus =
  | 'Logged In'
  | 'Need Login'
  | 'Need Manual Login'
  | 'Expired'
  | 'Checkpoint'
  | 'Sync Failed'
  | 'Unknown';

export interface AccountRow {
  id: number;
  label: string;
  contributor_name: string | null;
  email_hint: string | null;
  login_method: LoginMethod;
  profile_path: string | null;
  status: LoginStatus;
  notes: string | null;
  last_sync_at: string | null;
  last_upload_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetricSnapshotRow {
  id: number;
  account_id: number;
  portfolio_count: number | null;
  pending_count: number | null;
  approved_count: number | null;
  rejected_count: number | null;
  balance: number | null;
  earnings: number | null;
  downloads: number | null;
  detected_limit: number | null;
  remaining_limit: number | null;
  last_upload_at: string | null;
  raw_snapshot_json: string | null;
  synced_at: string;
}

export interface SyncLogRow {
  id: number;
  account_id: number;
  status: string;
  message: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface SettingRow {
  key: string;
  value: string;
}

let dbInstance: DatabaseType | null = null;

export function getDb(): DatabaseType {
  if (!dbInstance) {
    const db = new Database(getDbPath());
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    migrate(db);
    dbInstance = db;
  }
  return dbInstance;
}

/**
 * Test helper: opens an in-memory DB. Not used in prod paths.
 */
export function openInMemoryDb(): DatabaseType {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}

function migrate(db: DatabaseType): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      label            TEXT    NOT NULL,
      contributor_name TEXT,
      email_hint       TEXT,
      login_method     TEXT    NOT NULL CHECK (login_method IN ('browser', 'cookies')),
      profile_path     TEXT,
      status           TEXT    NOT NULL DEFAULT 'Unknown',
      notes            TEXT,
      last_sync_at     TEXT,
      last_upload_at   TEXT,
      created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS metric_snapshots (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id         INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      portfolio_count    INTEGER,
      pending_count      INTEGER,
      approved_count     INTEGER,
      rejected_count     INTEGER,
      balance            REAL,
      earnings           REAL,
      downloads          INTEGER,
      detected_limit     INTEGER,
      remaining_limit    INTEGER,
      last_upload_at     TEXT,
      raw_snapshot_json  TEXT,
      synced_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_metric_snapshots_account
      ON metric_snapshots(account_id, synced_at DESC);

    CREATE TABLE IF NOT EXISTS sync_logs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id  INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      status      TEXT    NOT NULL,
      message     TEXT,
      started_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_sync_logs_account
      ON sync_logs(account_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Idempotent ALTERs for upgrading older DB files in place.
  addColumnIfMissing(db, 'accounts', 'last_upload_at', 'TEXT');
  addColumnIfMissing(db, 'metric_snapshots', 'last_upload_at', 'TEXT');
}

function addColumnIfMissing(
  db: DatabaseType,
  table: string,
  column: string,
  type: string,
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (cols.some((c) => c.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}

/* ---------- account queries ---------- */

export function listAccounts(db = getDb()): AccountRow[] {
  return db
    .prepare('SELECT * FROM accounts ORDER BY created_at DESC, id DESC')
    .all() as AccountRow[];
}

export function getAccount(id: number, db = getDb()): AccountRow | undefined {
  return db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as
    | AccountRow
    | undefined;
}

export interface CreateAccountInput {
  label: string;
  contributor_name?: string | null;
  email_hint?: string | null;
  login_method: LoginMethod;
  notes?: string | null;
}

export function createAccount(input: CreateAccountInput, db = getDb()): AccountRow {
  const stmt = db.prepare(
    `INSERT INTO accounts (label, contributor_name, email_hint, login_method, notes, status)
     VALUES (@label, @contributor_name, @email_hint, @login_method, @notes, 'Need Login')`,
  );
  const result = stmt.run({
    label: input.label,
    contributor_name: input.contributor_name ?? null,
    email_hint: input.email_hint ?? null,
    login_method: input.login_method,
    notes: input.notes ?? null,
  });
  const created = getAccount(Number(result.lastInsertRowid), db);
  if (!created) {
    throw new Error('Failed to load account after insert');
  }
  return created;
}

export interface UpdateAccountInput {
  label?: string;
  contributor_name?: string | null;
  email_hint?: string | null;
  login_method?: LoginMethod;
  notes?: string | null;
  status?: LoginStatus;
  profile_path?: string | null;
  last_sync_at?: string | null;
  last_upload_at?: string | null;
}

export function updateAccount(
  id: number,
  input: UpdateAccountInput,
  db = getDb(),
): AccountRow | undefined {
  const fields: string[] = [];
  const params: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    fields.push(`${k} = @${k}`);
    params[k] = v;
  }
  if (fields.length === 0) return getAccount(id, db);
  fields.push(`updated_at = datetime('now')`);
  db.prepare(`UPDATE accounts SET ${fields.join(', ')} WHERE id = @id`).run(params);
  return getAccount(id, db);
}

export function deleteAccount(id: number, db = getDb()): void {
  db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
}

/* ---------- snapshot queries ---------- */

export interface InsertSnapshotInput {
  account_id: number;
  portfolio_count?: number | null;
  pending_count?: number | null;
  approved_count?: number | null;
  rejected_count?: number | null;
  balance?: number | null;
  earnings?: number | null;
  downloads?: number | null;
  detected_limit?: number | null;
  remaining_limit?: number | null;
  last_upload_at?: string | null;
  raw_snapshot_json?: string | null;
}

export function insertSnapshot(input: InsertSnapshotInput, db = getDb()): MetricSnapshotRow {
  const stmt = db.prepare(
    `INSERT INTO metric_snapshots
       (account_id, portfolio_count, pending_count, approved_count, rejected_count,
        balance, earnings, downloads, detected_limit, remaining_limit, last_upload_at, raw_snapshot_json)
     VALUES
       (@account_id, @portfolio_count, @pending_count, @approved_count, @rejected_count,
        @balance, @earnings, @downloads, @detected_limit, @remaining_limit, @last_upload_at, @raw_snapshot_json)`,
  );
  const result = stmt.run({
    account_id: input.account_id,
    portfolio_count: input.portfolio_count ?? null,
    pending_count: input.pending_count ?? null,
    approved_count: input.approved_count ?? null,
    rejected_count: input.rejected_count ?? null,
    balance: input.balance ?? null,
    earnings: input.earnings ?? null,
    downloads: input.downloads ?? null,
    detected_limit: input.detected_limit ?? null,
    remaining_limit: input.remaining_limit ?? null,
    last_upload_at: input.last_upload_at ?? null,
    raw_snapshot_json: input.raw_snapshot_json ?? null,
  });
  return db
    .prepare('SELECT * FROM metric_snapshots WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as MetricSnapshotRow;
}

export function latestSnapshotForAccount(
  accountId: number,
  db = getDb(),
): MetricSnapshotRow | undefined {
  return db
    .prepare(
      `SELECT * FROM metric_snapshots
       WHERE account_id = ?
       ORDER BY synced_at DESC, id DESC
       LIMIT 1`,
    )
    .get(accountId) as MetricSnapshotRow | undefined;
}

export function listSnapshots(
  filter: { accountId?: number; limit?: number } = {},
  db = getDb(),
): MetricSnapshotRow[] {
  const limit = Math.max(1, Math.min(filter.limit ?? 500, 5000));
  if (filter.accountId != null) {
    return db
      .prepare(
        `SELECT * FROM metric_snapshots
         WHERE account_id = ?
         ORDER BY synced_at DESC, id DESC
         LIMIT ?`,
      )
      .all(filter.accountId, limit) as MetricSnapshotRow[];
  }
  return db
    .prepare(
      `SELECT * FROM metric_snapshots
       ORDER BY synced_at DESC, id DESC
       LIMIT ?`,
    )
    .all(limit) as MetricSnapshotRow[];
}

/* ---------- sync log queries ---------- */

export function startSyncLog(
  accountId: number,
  message: string,
  db = getDb(),
): SyncLogRow {
  const result = db
    .prepare(
      `INSERT INTO sync_logs (account_id, status, message)
       VALUES (?, 'started', ?)`,
    )
    .run(accountId, message);
  return db
    .prepare('SELECT * FROM sync_logs WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as SyncLogRow;
}

export function finishSyncLog(
  id: number,
  status: string,
  message: string | null,
  db = getDb(),
): void {
  db.prepare(
    `UPDATE sync_logs
     SET status = ?, message = ?, finished_at = datetime('now')
     WHERE id = ?`,
  ).run(status, message, id);
}

export function listSyncLogs(accountId?: number, db = getDb()): SyncLogRow[] {
  if (accountId != null) {
    return db
      .prepare(
        `SELECT * FROM sync_logs WHERE account_id = ?
         ORDER BY started_at DESC, id DESC LIMIT 500`,
      )
      .all(accountId) as SyncLogRow[];
  }
  return db
    .prepare(
      `SELECT * FROM sync_logs ORDER BY started_at DESC, id DESC LIMIT 500`,
    )
    .all() as SyncLogRow[];
}

/* ---------- settings ---------- */

export function getSetting(key: string, db = getDb()): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value;
}

export function setSetting(key: string, value: string, db = getDb()): void {
  db.prepare(
    `INSERT INTO settings(key, value) VALUES(?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}

export function listSettings(db = getDb()): SettingRow[] {
  return db.prepare('SELECT * FROM settings ORDER BY key ASC').all() as SettingRow[];
}
