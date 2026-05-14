/**
 * Reads the Adobe Stock Contributor dashboard for an account and extracts the
 * metrics described in PRD §5.5.
 *
 * Important: this scraper does NOT bypass any Adobe security controls. If the
 * page presents a login form, CAPTCHA, checkpoint, or 2FA prompt, the scraper
 * stops and returns a status that the UI surfaces as `Need Manual Login` or
 * `Checkpoint`. Selectors are deliberately broad/fallback-heavy because
 * Adobe's markup may differ between locales and rollouts; unknown metrics are
 * left as `null` so the UI can show `Unknown` instead of fake numbers.
 */

import type { Page } from 'playwright';
import type { BrowserContext } from 'playwright';
import type { LoginStatus } from '../db';
import { CONTRIBUTOR_DASHBOARD_URL } from './browser';
import { logger } from '../logger';

export interface ScrapedMetrics {
  contributor_name: string | null;
  portfolio_count: number | null;
  pending_count: number | null;
  approved_count: number | null;
  rejected_count: number | null;
  balance: number | null;
  earnings: number | null;
  downloads: number | null;
  detected_limit: number | null;
  remaining_limit: number | null;
  /** ISO-8601 date (YYYY-MM-DD) of the most recent submission/upload if detectable. */
  last_upload_at: string | null;
  raw_text: string;
}

export interface ScrapeResult {
  status: LoginStatus;
  message: string;
  metrics: ScrapedMetrics | null;
}

const CHALLENGE_KEYWORDS = [
  /captcha/i,
  /verify (your )?identity/i,
  /two[- ]?factor/i,
  /2fa/i,
  /security check/i,
  /are you human/i,
  /unusual activity/i,
  /checkpoint/i,
];

const LOGIN_KEYWORDS = [
  /sign in to your account/i,
  /sign in to adobe/i,
  /please sign in/i,
  /login\.adobe\.com/i,
];

export async function scrapeContributorDashboard(
  context: BrowserContext,
): Promise<ScrapeResult> {
  const pages = context.pages();
  const page: Page = pages.length > 0 ? pages[0] : await context.newPage();
  try {
    await page.goto(CONTRIBUTOR_DASHBOARD_URL, {
      waitUntil: 'domcontentloaded',
      timeout: 45_000,
    });
  } catch (err) {
    return {
      status: 'Sync Failed',
      message: `Failed to load contributor page: ${(err as Error).message}`,
      metrics: null,
    };
  }

  // Give the page a brief idle window so client-side rendering finishes.
  try {
    await page.waitForLoadState('networkidle', { timeout: 15_000 });
  } catch {
    // Some Adobe pages keep streaming requests indefinitely; that's OK.
  }

  const url = page.url();
  const textContent = (await safeText(page)).slice(0, 200_000);

  if (LOGIN_KEYWORDS.some((re) => re.test(textContent)) || /login\.adobe\.com/i.test(url)) {
    return {
      status: 'Need Login',
      message: 'Adobe sign-in page detected. Please log in via Open Browser.',
      metrics: null,
    };
  }

  if (CHALLENGE_KEYWORDS.some((re) => re.test(textContent))) {
    return {
      status: 'Checkpoint',
      message:
        'Adobe is asking for manual verification (CAPTCHA / 2FA / checkpoint). Please resolve it in the browser.',
      metrics: null,
    };
  }

  const metrics = parseMetricsFromText(textContent);
  const contributorName = await readContributorName(page);
  metrics.contributor_name = contributorName;

  // Heuristic: if we couldn't find a single numeric metric, treat this as
  // session-expired so the user knows to re-login rather than thinking the
  // sync simply returned zero values.
  const anyMetric =
    metrics.portfolio_count != null ||
    metrics.balance != null ||
    metrics.earnings != null ||
    metrics.downloads != null ||
    metrics.pending_count != null ||
    metrics.approved_count != null ||
    metrics.rejected_count != null ||
    metrics.last_upload_at != null;
  if (!anyMetric && !contributorName) {
    return {
      status: 'Expired',
      message: 'No metrics detected — session may have expired or the page layout changed.',
      metrics,
    };
  }

  return {
    status: 'Logged In',
    message: 'Sync completed.',
    metrics,
  };
}

async function safeText(page: Page): Promise<string> {
  try {
    return (await page.locator('body').innerText({ timeout: 5_000 })) || '';
  } catch {
    try {
      return await page.content();
    } catch {
      return '';
    }
  }
}

async function readContributorName(page: Page): Promise<string | null> {
  const candidates = [
    '[data-test*="contributor-name"]',
    '[data-testid*="contributor"]',
    'header [data-testid*="user"]',
    'header [aria-label*="account"]',
    '[class*="contributorName"]',
  ];
  for (const sel of candidates) {
    try {
      const el = page.locator(sel).first();
      if ((await el.count()) > 0) {
        const text = (await el.innerText({ timeout: 1500 })).trim();
        if (text) return text;
      }
    } catch {
      // ignore selector misses
    }
  }
  return null;
}

// last_upload_at is handled by parseLastUploadDate, not by the numeric label
// regex table below.
const LABELS: Record<
  keyof Omit<ScrapedMetrics, 'contributor_name' | 'raw_text' | 'last_upload_at'>,
  RegExp[]
> = {
  portfolio_count: [
    /portfolio\s*(?:size|count)?\s*[:-]?\s*([\d.,]+)/i,
    /(?:total\s+)?assets?\s*[:-]?\s*([\d.,]+)/i,
    /approved\s+files?\s*[:-]?\s*([\d.,]+)/i,
  ],
  pending_count: [/pending(?:\s+review)?\s*[:-]?\s*([\d.,]+)/i],
  approved_count: [/approved\s*[:-]?\s*([\d.,]+)/i],
  rejected_count: [/rejected\s*[:-]?\s*([\d.,]+)/i],
  balance: [
    /(?:current\s+)?balance\s*[:-]?\s*\$?\s*([\d.,]+)/i,
    /available\s+balance\s*[:-]?\s*\$?\s*([\d.,]+)/i,
  ],
  earnings: [
    /total\s+earnings?\s*[:-]?\s*\$?\s*([\d.,]+)/i,
    /lifetime\s+earnings?\s*[:-]?\s*\$?\s*([\d.,]+)/i,
    /earnings?\s*[:-]?\s*\$?\s*([\d.,]+)/i,
  ],
  downloads: [
    /(?:total\s+)?downloads?\s*[:-]?\s*([\d.,]+)/i,
    /downloads?\s+this\s+(?:month|period)\s*[:-]?\s*([\d.,]+)/i,
  ],
  detected_limit: [
    /submission\s+limit\s*[:-]?\s*([\d.,]+)/i,
    /upload\s+limit\s*[:-]?\s*([\d.,]+)/i,
    /weekly\s+limit\s*[:-]?\s*([\d.,]+)/i,
  ],
  remaining_limit: [
    /remaining\s+(?:submissions?|uploads?)\s*[:-]?\s*([\d.,]+)/i,
    /uploads?\s+remaining\s*[:-]?\s*([\d.,]+)/i,
  ],
};

export function parseMetricsFromText(text: string): ScrapedMetrics {
  const out: ScrapedMetrics = {
    contributor_name: null,
    portfolio_count: null,
    pending_count: null,
    approved_count: null,
    rejected_count: null,
    balance: null,
    earnings: null,
    downloads: null,
    detected_limit: null,
    remaining_limit: null,
    last_upload_at: null,
    raw_text: text,
  };
  (Object.keys(LABELS) as Array<keyof typeof LABELS>).forEach((key) => {
    for (const re of LABELS[key]) {
      const m = text.match(re);
      if (m && m[1] != null) {
        const num = toNumber(m[1]);
        if (num != null) {
          // Use type-safe property write
          (out[key] as number | null) = num;
          break;
        }
      }
    }
  });
  out.last_upload_at = parseLastUploadDate(text);
  return out;
}

function toNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\s,]/g, '');
  if (!/^[-+]?\d*(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (Number.isNaN(n) || !Number.isFinite(n)) return null;
  return n;
}

/**
 * Best-effort parser for a "Last submitted / Last uploaded / Most recent submission"
 * date label on the contributor dashboard. Returns an ISO date (`YYYY-MM-DD`) or
 * `null` if no recognisable date is found. Supports a few common shapes:
 *   - "Last submitted: January 5, 2026"
 *   - "Last upload: 2026-01-05"
 *   - "Most recent submission: 5 Jan 2026"
 *   - "Last uploaded 3 days ago"
 */
export function parseLastUploadDate(text: string, now: Date = new Date()): string | null {
  const labelPattern =
    /(?:last\s+(?:upload(?:ed)?|submitted|submission)|most\s+recent\s+(?:upload|submission))(?:\s+on)?\s*[:-]?\s*([^\n\r]{1,80})/i;
  const m = text.match(labelPattern);
  if (!m) return null;
  const candidate = m[1].trim();

  // "3 days ago" / "yesterday" / "today"
  const relative = candidate.match(/(?:(\d{1,4})\s+day(?:s)?\s+ago|today|yesterday)/i);
  if (relative) {
    const days = relative[0].toLowerCase() === 'today'
      ? 0
      : relative[0].toLowerCase() === 'yesterday'
      ? 1
      : Number(relative[1]);
    if (Number.isFinite(days) && days >= 0 && days < 4000) {
      const d = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      return toIsoDate(d);
    }
  }

  // ISO-ish: 2026-01-05, 2026/01/05
  const iso = candidate.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const mo = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidYmd(y, mo, d)) return formatYmd(y, mo, d);
  }

  // "January 5, 2026" / "Jan 5, 2026" / "5 Jan 2026" / "5 January 2026"
  const monthMap: Record<string, number> = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
    may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
    september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
  };
  const nameFirst = candidate.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember|t)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b[ ,]+(\d{1,2})(?:[ ,]+|st|nd|rd|th)*\s*[, ]?\s*(\d{4})/i,
  );
  if (nameFirst) {
    const mo = monthMap[nameFirst[1].toLowerCase()];
    const d = Number(nameFirst[2]);
    const y = Number(nameFirst[3]);
    if (mo && isValidYmd(y, mo, d)) return formatYmd(y, mo, d);
  }
  const dayFirst = candidate.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember|t)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{4})/i,
  );
  if (dayFirst) {
    const d = Number(dayFirst[1]);
    const mo = monthMap[dayFirst[2].toLowerCase()];
    const y = Number(dayFirst[3]);
    if (mo && isValidYmd(y, mo, d)) return formatYmd(y, mo, d);
  }

  return null;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  if (y < 1990 || y > 2200) return false;
  return true;
}

function formatYmd(y: number, m: number, d: number): string {
  return `${y.toString().padStart(4, '0')}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
}

function toIsoDate(d: Date): string {
  return formatYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function summarizeForLog(metrics: ScrapedMetrics | null): string {
  if (!metrics) return 'no metrics';
  const fields: string[] = [];
  if (metrics.portfolio_count != null) fields.push(`portfolio=${metrics.portfolio_count}`);
  if (metrics.pending_count != null) fields.push(`pending=${metrics.pending_count}`);
  if (metrics.balance != null) fields.push(`balance=${metrics.balance}`);
  if (metrics.earnings != null) fields.push(`earnings=${metrics.earnings}`);
  if (metrics.downloads != null) fields.push(`downloads=${metrics.downloads}`);
  if (metrics.last_upload_at != null) fields.push(`last_upload=${metrics.last_upload_at}`);
  if (fields.length === 0) return 'no metrics extracted';
  return fields.join(', ');
}

// Internal export only used in tests — not for logger consumers.
export const __internal = { logger };
