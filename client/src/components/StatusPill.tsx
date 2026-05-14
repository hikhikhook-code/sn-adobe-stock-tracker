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
