/**
 * Helpers for parsing user-supplied cookie strings.
 *
 * Two supported formats (per PRD §5.3):
 *   - `Raw Cookie Header`   : `name1=value1; name2=value2`
 *   - `JSON Cookie Export`  : array of objects as exported by browser extensions
 *
 * The parsed cookies are returned as Playwright `Cookie` shapes ready to be
 * injected into a persistent context. The original input is NEVER persisted
 * anywhere besides the per-account browser profile on disk.
 */

import type { Cookie } from 'playwright';

export type CookieFormat = 'raw' | 'json';

const DEFAULT_DOMAIN = '.adobe.com';
const VALID_SAMESITE: ReadonlyArray<Cookie['sameSite']> = ['Strict', 'Lax', 'None'];

export interface ParsedCookies {
  cookies: Cookie[];
  count: number;
}

export function parseCookies(
  input: string,
  format: CookieFormat,
  targetDomain = DEFAULT_DOMAIN,
): ParsedCookies {
  if (!input || !input.trim()) {
    return { cookies: [], count: 0 };
  }
  const cookies = format === 'raw'
    ? parseRawHeader(input, targetDomain)
    : parseJsonExport(input, targetDomain);
  return { cookies, count: cookies.length };
}

function parseRawHeader(input: string, targetDomain: string): Cookie[] {
  const domain = normalizeDomain(targetDomain);
  return input
    .split(/;\s*/)
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map<Cookie | null>((pair) => {
      const eq = pair.indexOf('=');
      if (eq <= 0) return null;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!name) return null;
      return {
        name,
        value,
        domain,
        path: '/',
        httpOnly: false,
        secure: true,
        sameSite: 'Lax',
        expires: -1,
      };
    })
    .filter((c): c is Cookie => c !== null);
}

function parseJsonExport(input: string, targetDomain: string): Cookie[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    throw new Error('JSON cookie input is not valid JSON.');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('JSON cookie input must be an array of cookie objects.');
  }
  const fallbackDomain = normalizeDomain(targetDomain);
  return parsed
    .map<Cookie | null>((raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const r = raw as Record<string, unknown>;
      const name = typeof r.name === 'string' ? r.name : null;
      const value = typeof r.value === 'string' ? r.value : null;
      if (!name || value == null) return null;
      const domainRaw = typeof r.domain === 'string' && r.domain ? r.domain : fallbackDomain;
      const sameSiteRaw = typeof r.sameSite === 'string'
        ? (r.sameSite as string).charAt(0).toUpperCase() + (r.sameSite as string).slice(1).toLowerCase()
        : 'Lax';
      const sameSite = (VALID_SAMESITE as ReadonlyArray<string>).includes(sameSiteRaw)
        ? (sameSiteRaw as Cookie['sameSite'])
        : 'Lax';
      const expires = typeof r.expirationDate === 'number'
        ? Math.floor(r.expirationDate)
        : typeof r.expires === 'number'
        ? Math.floor(r.expires)
        : -1;
      return {
        name,
        value,
        domain: normalizeDomain(domainRaw),
        path: typeof r.path === 'string' && r.path ? r.path : '/',
        httpOnly: Boolean(r.httpOnly),
        secure: typeof r.secure === 'boolean' ? r.secure : true,
        sameSite,
        expires,
      };
    })
    .filter((c): c is Cookie => c !== null);
}

function normalizeDomain(d: string): string {
  const trimmed = d.trim();
  if (!trimmed) return DEFAULT_DOMAIN;
  // Playwright expects domains to start with a dot when they should match subdomains.
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const u = new URL(trimmed);
      return u.hostname.startsWith('.') ? u.hostname : `.${u.hostname}`;
    } catch {
      return trimmed;
    }
  }
  if (trimmed.includes('.') && !trimmed.startsWith('.')) {
    return `.${trimmed}`;
  }
  return trimmed;
}
