/**
 * Tiny logger that aggressively redacts anything that looks like a cookie,
 * session token, or authorization header. The app is local-only but we still
 * never want secrets ending up on disk in logs or in the terminal scrollback.
 */

const SENSITIVE_KEY_PATTERN = /(cookie|set-cookie|authorization|x-api-key|token|session|password|secret)/i;

const REDACTED = '[REDACTED]';

function redactValue(value: unknown): unknown {
  if (value == null) return value;
  if (typeof value === 'string') {
    if (value.length > 40 && /[=;]/.test(value)) {
      // Looks like a serialized cookie / header blob.
      return REDACTED;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((v) => redactValue(v));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = REDACTED;
      } else {
        out[k] = redactValue(v);
      }
    }
    return out;
  }
  return value;
}

function format(level: string, msg: string, meta?: unknown): string {
  const stamp = new Date().toISOString();
  if (meta === undefined) {
    return `[${stamp}] ${level} ${msg}`;
  }
  try {
    return `[${stamp}] ${level} ${msg} ${JSON.stringify(redactValue(meta))}`;
  } catch {
    return `[${stamp}] ${level} ${msg} [unserializable meta]`;
  }
}

export const logger = {
  info(msg: string, meta?: unknown): void {
    console.log(format('INFO ', msg, meta));
  },
  warn(msg: string, meta?: unknown): void {
    console.warn(format('WARN ', msg, meta));
  },
  error(msg: string, meta?: unknown): void {
    console.error(format('ERROR', msg, meta));
  },
  debug(msg: string, meta?: unknown): void {
    if (process.env.SN_ADOBE_DEBUG) {
      console.log(format('DEBUG', msg, meta));
    }
  },
};
