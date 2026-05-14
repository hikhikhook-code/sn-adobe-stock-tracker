import { useCallback, useEffect, useState } from 'react';
import { api, exportUrls, type Account, type MetricSnapshot } from '../api';
import { formatDate, formatNumber } from '../components/StatusPill';

export function History(): JSX.Element {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [snapshots, setSnapshots] = useState<MetricSnapshot[]>([]);
  const [filter, setFilter] = useState<number | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [accountsRes, snapshotsRes] = await Promise.all([
        api.listAccounts(),
        api.listSnapshots(filter === 'all' ? undefined : filter),
      ]);
      setAccounts(accountsRes.accounts);
      setSnapshots(snapshotsRes.snapshots);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  return (
    <>
      <h2>History</h2>
      <div className="toolbar">
        <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          Filter by account:
          <select
            value={filter === 'all' ? 'all' : String(filter)}
            onChange={(e) => setFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            style={{ background: 'var(--panel-2)', color: 'var(--text)', border: '1px solid var(--border)', padding: '6px 8px', borderRadius: 6 }}
          >
            <option value="all">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
        </label>
        <a
          className="btn"
          href={exportUrls.historyCsv(filter === 'all' ? undefined : filter)}
          download
        >
          Export CSV
        </a>
      </div>

      {err && <div className="card status danger">{err}</div>}
      {loading ? (
        <div className="empty">Loading…</div>
      ) : snapshots.length === 0 ? (
        <div className="empty">No sync history yet.</div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Synced at</th>
                <th>Account</th>
                <th className="right">Portfolio</th>
                <th className="right">Pending</th>
                <th className="right">Approved</th>
                <th className="right">Rejected</th>
                <th className="right">Balance</th>
                <th className="right">Earnings</th>
                <th className="right">Downloads</th>
                <th className="right">Limit</th>
                <th className="right">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {snapshots.map((s) => (
                <tr key={s.id}>
                  <td className="nowrap muted">{formatDate(s.synced_at)}</td>
                  <td>{accountById.get(s.account_id)?.label ?? `Account #${s.account_id}`}</td>
                  <td className="right">{formatNumber(s.portfolio_count)}</td>
                  <td className="right">{formatNumber(s.pending_count)}</td>
                  <td className="right">{formatNumber(s.approved_count)}</td>
                  <td className="right">{formatNumber(s.rejected_count)}</td>
                  <td className="right">{formatNumber(s.balance)}</td>
                  <td className="right">{formatNumber(s.earnings)}</td>
                  <td className="right">{formatNumber(s.downloads)}</td>
                  <td className="right">{formatNumber(s.detected_limit)}</td>
                  <td className="right">{formatNumber(s.remaining_limit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
