import type { LoginStatus } from '../api';

export function StatusPill({ status }: { status: LoginStatus }): JSX.Element {
  let cls = 'status muted';
  if (status === 'Logged In') cls = 'status ok';
  else if (status === 'Sync Failed' || status === 'Expired') cls = 'status danger';
  else if (status === 'Need Login' || status === 'Need Manual Login' || status === 'Checkpoint')
    cls = 'status warn';
  return <span className={cls}>{status}</span>;
}

export function formatNumber(value: number | null | undefined): string {
  if (value == null) return 'Unknown';
  if (Number.isInteger(value)) return value.toLocaleString();
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '—';
  // ISO YYYY-MM-DD passes straight through Date; render in user locale.
  try {
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
    return d.toLocaleDateString();
  } catch {
    return value;
  }
}

export function daysSince(value: string | null | undefined, now: Date = new Date()): number | null {
  if (!value) return null;
  const ms = (/^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.floor((now.getTime() - ms) / (24 * 60 * 60 * 1000));
}

/**
 * Renders the per-account "Last Upload" cell with a red badge when the last
 * upload is older than `thresholdDays`, an orange warn when within 2 days of
 * the threshold, and a muted dash when the date is unknown.
 */
export function LastUploadBadge({
  date,
  thresholdDays,
}: {
  date: string | null | undefined;
  thresholdDays: number;
}): JSX.Element {
  const days = daysSince(date);
  if (days == null) {
    return <span className="status muted nowrap" title="Last upload date is unknown">Unknown</span>;
  }
  const label = days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
  let cls = 'status ok nowrap';
  let title = `Last upload: ${formatDateOnly(date)} (${label})`;
  if (days >= thresholdDays) {
    cls = 'status danger nowrap';
    title = `Last upload was ${label}. Threshold is ${thresholdDays} days — time to upload!`;
  } else if (days >= Math.max(thresholdDays - 2, 1)) {
    cls = 'status warn nowrap';
    title = `Last upload was ${label} (threshold ${thresholdDays} days).`;
  }
  return (
    <span className={cls} title={title}>
      {formatDateOnly(date)} <span style={{ opacity: 0.8 }}>· {label}</span>
    </span>
  );
}
