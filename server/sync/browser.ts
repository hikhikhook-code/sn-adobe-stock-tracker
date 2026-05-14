/**
 * Playwright wrapper used by the rest of the server.
 *
 * Each account has its own persistent browser context backed by a folder on
 * disk (the "profile"). That folder is where cookies and session state live —
 * we never copy that state into SQLite, never log it, and never return it via
 * the API.
 */

import type { BrowserContext, Cookie } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { getAccountProfileDir } from '../paths';
import { logger } from '../logger';

const CONTRIBUTOR_URL = 'https://contributor.stock.adobe.com/en';

type PlaywrightModule = typeof import('playwright');

let cachedPlaywright: PlaywrightModule | null = null;

async function loadPlaywright(): Promise<PlaywrightModule> {
  if (!cachedPlaywright) {
    cachedPlaywright = await import('playwright');
  }
  return cachedPlaywright;
}

export interface OpenBrowserOptions {
  headless?: boolean;
  /** If provided, the page will navigate to this URL after open. Defaults to the contributor dashboard. */
  url?: string;
  /** Cookies to add to the context before navigation. */
  cookies?: Cookie[];
}

export interface OpenBrowserResult {
  /** The profile directory used for this session. */
  profileDir: string;
  /** Close the context (only call when the operation is fully complete). */
  close: () => Promise<void>;
  context: BrowserContext;
}

/**
 * Launches Chromium with a persistent user-data-dir for this account.
 * Returns the context plus a close() helper. Callers MUST call close().
 */
export async function openAccountBrowser(
  accountId: number,
  options: OpenBrowserOptions = {},
): Promise<OpenBrowserResult> {
  const { chromium } = await loadPlaywright();
  const profileDir = getAccountProfileDir(accountId);

  const context = await chromium.launchPersistentContext(profileDir, {
    headless: options.headless ?? false,
    viewport: { width: 1280, height: 800 },
    // Reasonable defaults so we don't look like a bot — we do not bypass any
    // checks though, just present a normal-looking browser.
    userAgent: undefined,
    args: [],
  });

  if (options.cookies && options.cookies.length > 0) {
    await context.addCookies(options.cookies);
    logger.info('Injected cookies into profile', {
      accountId,
      count: options.cookies.length,
    });
  }

  const url = options.url ?? CONTRIBUTOR_URL;
  const pages = context.pages();
  const page = pages.length > 0 ? pages[0] : await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  } catch (err) {
    logger.warn('Failed to navigate to contributor page', {
      accountId,
      err: (err as Error).message,
    });
  }

  return {
    profileDir,
    context,
    close: async () => {
      try {
        await context.close();
      } catch (err) {
        logger.warn('Error closing context', { accountId, err: (err as Error).message });
      }
    },
  };
}

/**
 * Inject cookies into the account's profile by briefly opening a headless
 * persistent context, adding the cookies, and closing it. The profile keeps
 * the cookies on disk.
 */
export async function importCookiesIntoProfile(
  accountId: number,
  cookies: Cookie[],
): Promise<void> {
  if (cookies.length === 0) return;
  const { chromium } = await loadPlaywright();
  const profileDir = getAccountProfileDir(accountId);
  const context = await chromium.launchPersistentContext(profileDir, { headless: true });
  try {
    await context.addCookies(cookies);
    logger.info('Cookies imported into account profile', {
      accountId,
      count: cookies.length,
    });
  } finally {
    await context.close();
  }
}

/**
 * Removes the on-disk profile folder for an account (session reset).
 */
export async function deleteAccountProfile(accountId: number): Promise<void> {
  const profileDir = getAccountProfileDir(accountId);
  try {
    await fs.rm(profileDir, { recursive: true, force: true });
    logger.info('Deleted profile folder', { accountId, profileDir: path.basename(profileDir) });
  } catch (err) {
    logger.warn('Failed to delete profile folder', {
      accountId,
      err: (err as Error).message,
    });
  }
}

export const CONTRIBUTOR_DASHBOARD_URL = CONTRIBUTOR_URL;
