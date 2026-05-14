import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

/**
 * Resolves the directory used to store local app data:
 *   - SQLite database
 *   - Per-account Playwright browser profiles
 *   - Any other purely local artifacts
 *
 * Override with the `SN_ADOBE_DATA_DIR` env var or via the Settings table at runtime.
 */
export function getDefaultDataDir(): string {
  const override = process.env.SN_ADOBE_DATA_DIR?.trim();
  if (override) {
    return path.resolve(override);
  }
  return path.join(os.homedir(), '.sn-adobe-stock-tracker');
}

export function ensureDir(p: string): string {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function getProfilesDir(dataDir = getDefaultDataDir()): string {
  return ensureDir(path.join(dataDir, 'profiles'));
}

export function getDbPath(dataDir = getDefaultDataDir()): string {
  ensureDir(dataDir);
  return path.join(dataDir, 'tracker.db');
}

/**
 * Returns the per-account profile directory. The directory is created lazily
 * so callers can rely on it existing on disk after this returns.
 */
export function getAccountProfileDir(accountId: number, dataDir = getDefaultDataDir()): string {
  return ensureDir(path.join(getProfilesDir(dataDir), `account-${accountId}`));
}
