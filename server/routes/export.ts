import { Router } from 'express';
import {
  latestSnapshotForAccount,
  listAccounts,
  listSnapshots,
  type AccountRow,
  type MetricSnapshotRow,
} from '../db';

export const exportRouter = Router();

function csvEscape(value: unknown): string {
  if (value == null) return '';
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildAccountsCsv(): string {
  const header = [
    'account_label',
    'contributor_name',
    'portfolio_count',
    'balance',
    'earnings',
    'downloads',
    'pending_review',
    'submission_limit',
    'last_upload',
    'last_sync',
  ];
  const rows: string[][] = [header];
  const accounts = listAccounts();
  for (const acc of accounts) {
    const snap = latestSnapshotForAccount(acc.id);
    rows.push([
      acc.label,
      acc.contributor_name ?? '',
      snap?.portfolio_count?.toString() ?? '',
      snap?.balance?.toString() ?? '',
      snap?.earnings?.toString() ?? '',
      snap?.downloads?.toString() ?? '',
      snap?.pending_count?.toString() ?? '',
      snap?.detected_limit?.toString() ?? '',
      acc.last_upload_at ?? '',
      acc.last_sync_at ?? '',
    ]);
  }
  return rows.map((r) => r.map(csvEscape).join(',')).join('\n');
}

function buildHistoryCsv(accountId?: number): string {
  const header = [
    'account_label',
    'synced_at',
    'portfolio_count',
    'pending_count',
    'approved_count',
    'rejected_count',
    'balance',
    'earnings',
    'downloads',
    'detected_limit',
    'remaining_limit',
    'last_upload',
  ];
  const accounts = listAccounts();
  const accountById = new Map<number, AccountRow>(accounts.map((a) => [a.id, a]));
  const snapshots: MetricSnapshotRow[] = listSnapshots({ accountId, limit: 5000 });
  const rows: string[][] = [header];
  for (const snap of snapshots) {
    const acc = accountById.get(snap.account_id);
    rows.push([
      acc?.label ?? `account-${snap.account_id}`,
      snap.synced_at,
      snap.portfolio_count?.toString() ?? '',
      snap.pending_count?.toString() ?? '',
      snap.approved_count?.toString() ?? '',
      snap.rejected_count?.toString() ?? '',
      snap.balance?.toString() ?? '',
      snap.earnings?.toString() ?? '',
      snap.downloads?.toString() ?? '',
      snap.detected_limit?.toString() ?? '',
      snap.remaining_limit?.toString() ?? '',
      snap.last_upload_at ?? '',
    ]);
  }
  return rows.map((r) => r.map(csvEscape).join(',')).join('\n');
}

exportRouter.get('/accounts.csv', (_req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="accounts.csv"');
  res.send(buildAccountsCsv());
});

exportRouter.get('/history.csv', (req, res) => {
  const accountId = req.query.account_id ? Number(req.query.account_id) : undefined;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="history.csv"');
  res.send(buildHistoryCsv(accountId));
});
