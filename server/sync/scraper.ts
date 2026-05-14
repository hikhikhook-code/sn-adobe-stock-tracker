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
    metrics.rejected_count != null;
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

const LABELS: Record<keyof Omit<ScrapedMetrics, 'contributor_name' | 'raw_text'>, RegExp[]> = {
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

export function summarizeForLog(metrics: ScrapedMetrics | null): string {
  if (!metrics) return 'no metrics';
  const fields: string[] = [];
  if (metrics.portfolio_count != null) fields.push(`portfolio=${metrics.portfolio_count}`);
  if (metrics.pending_count != null) fields.push(`pending=${metrics.pending_count}`);
  if (metrics.balance != null) fields.push(`balance=${metrics.balance}`);
  if (metrics.earnings != null) fields.push(`earnings=${metrics.earnings}`);
  if (metrics.downloads != null) fields.push(`downloads=${metrics.downloads}`);
  if (fields.length === 0) return 'no metrics extracted';
  return fields.join(', ');
}

// Internal export only used in tests — not for logger consumers.
export const __internal = { logger };
