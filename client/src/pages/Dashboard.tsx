import { useEffect, useState } from 'react';
import { api, type Account } from '../api';
import { StatusPill, formatDate, formatNumber } from '../components/StatusPill';
import type { Page } from '../App';

export function Dashboard({ onNavigate }: { onNavigate: (p: Page) => void }): JSX.Element {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.listAccounts()
      .then((r) => setAccounts(r.accounts))
      .catch((e) => setErr((e as Error).message));
  }, []);

  if (err) return <div className="card status danger">{err}</div>;
  if (!accounts) return <div className="empty">Loading…</div>;

  const totalAccounts = accounts.length;
  const loggedIn = accounts.filter((a) => a.status === 'Logged In').length;
  const totalPortfolio = accounts.reduce(
    (sum, a) => sum + (a.latest_snapshot?.portfolio_count ?? 0),
    0,
  );
  const totalBalance = accounts.reduce(
    (sum, a) => sum + (a.latest_snapshot?.balance ?? 0),
    0,
  );

  return (
    <>
      <h2>Dashboard</h2>
      <div className="cards">
        <div className="card">
          <div className="label">Total Accounts</div>
          <div className="value">{totalAccounts}</div>
        </div>
        <div className="card">
          <div className="label">Logged In</div>
          <div className="value">{loggedIn}</div>
        </div>
        <div className="card">
          <div className="label">Total Portfolio</div>
          <div className="value">{formatNumber(totalPortfolio)}</div>
        </div>
        <div className="card">
          <div className="label">Total Balance</div>
          <div className="value">{formatNumber(totalBalance)}</div>
        </div>
      </div>

      <h3>Latest Sync</h3>
      {accounts.length === 0 ? (
        <div className="empty">
          No accounts yet. <button className="btn" onClick={() => onNavigate('accounts')}>Add an account →</button>
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Label</th>
                <th>Contributor</th>
                <th>Status</th>
                <th className="right">Portfolio</th>
                <th className="right">Pending</th>
                <th className="right">Balance</th>
                <th className="right">Earnings</th>
                <th className="right">Downloads</th>
                <th>Last Sync</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}>
                  <td>{a.label}</td>
                  <td className="muted">{a.contributor_name ?? '—'}</td>
                  <td><StatusPill status={a.status} /></td>
                  <td className="right">{formatNumber(a.latest_snapshot?.portfolio_count ?? null)}</td>
                  <td className="right">{formatNumber(a.latest_snapshot?.pending_count ?? null)}</td>
                  <td className="right">{formatNumber(a.latest_snapshot?.balance ?? null)}</td>
                  <td className="right">{formatNumber(a.latest_snapshot?.earnings ?? null)}</td>
                  <td className="right">{formatNumber(a.latest_snapshot?.downloads ?? null)}</td>
                  <td className="nowrap muted">{formatDate(a.last_sync_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
