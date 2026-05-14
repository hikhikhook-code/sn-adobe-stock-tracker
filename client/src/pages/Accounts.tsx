import { useCallback, useEffect, useState } from 'react';
import { api, exportUrls, type Account } from '../api';
import { AccountForm } from '../components/AccountForm';
import { ImportCookiesModal } from '../components/ImportCookiesModal';
import { LastUploadBadge, StatusPill, formatDate, formatNumber } from '../components/StatusPill';
import { useToast } from '../components/ToastProvider';

export function Accounts(): JSX.Element {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [threshold, setThreshold] = useState(7);
  const [err, setErr] = useState<string | null>(null);
  const [showForm, setShowForm] = useState<{ kind: 'create' } | { kind: 'edit'; account: Account } | null>(null);
  const [cookieModalFor, setCookieModalFor] = useState<Account | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const { notify } = useToast();

  const refresh = useCallback(() => {
    api.listAccounts().then((r) => setAccounts(r.accounts)).catch((e) => setErr((e as Error).message));
  }, []);

  useEffect(() => {
    refresh();
    api.getSettings().then((s) => setThreshold(s.upload_threshold_days)).catch(() => {
      // non-fatal: fall back to default 7
    });
  }, [refresh]);

  if (err) return <div className="card status danger">{err}</div>;
  if (!accounts) return <div className="empty">Loading…</div>;

  const onSync = async (a: Account) => {
    setBusyId(a.id);
    try {
      const r = await api.syncAccount(a.id);
      notify(`${a.label}: ${r.result.status} — ${r.result.message}`, r.result.status === 'Logged In' ? 'ok' : 'info');
      refresh();
    } catch (e) {
      notify(`Sync failed: ${(e as Error).message}`, 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const onOpenBrowser = async (a: Account) => {
    setBusyId(a.id);
    try {
      await api.openBrowser(a.id);
      notify(`Opened login browser for ${a.label}. Please sign in manually.`, 'ok');
    } catch (e) {
      notify(`Failed to open browser: ${(e as Error).message}`, 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const onClearSession = async (a: Account) => {
    if (!window.confirm(`Delete the local browser session for "${a.label}"? You will need to log in again.`)) return;
    setBusyId(a.id);
    try {
      await api.clearSession(a.id);
      notify(`Session cleared for ${a.label}`, 'ok');
      refresh();
    } catch (e) {
      notify(`Failed to clear session: ${(e as Error).message}`, 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const onDelete = async (a: Account) => {
    if (!window.confirm(`Delete account "${a.label}" and all its local data? This cannot be undone.`)) return;
    setBusyId(a.id);
    try {
      await api.deleteAccount(a.id);
      notify(`Deleted ${a.label}`, 'ok');
      refresh();
    } catch (e) {
      notify(`Failed to delete: ${(e as Error).message}`, 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const onSyncAll = async () => {
    setSyncingAll(true);
    try {
      const r = await api.syncAll(2000);
      notify(`Synced ${r.results.length} account(s).`, 'ok');
      refresh();
    } catch (e) {
      notify(`Sync All failed: ${(e as Error).message}`, 'danger');
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <>
      <h2>Accounts</h2>
      <div className="toolbar">
        <button className="btn primary" onClick={() => setShowForm({ kind: 'create' })}>+ Add Account</button>
        <button className="btn" onClick={onSyncAll} disabled={syncingAll || accounts.length === 0}>
          {syncingAll ? 'Syncing all…' : 'Sync All'}
        </button>
        <a className="btn" href={exportUrls.accountsCsv} download>Export accounts CSV</a>
      </div>

      {accounts.length === 0 ? (
        <div className="empty">No accounts yet. Click <b>Add Account</b> to create one.</div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Label</th>
                <th>Contributor</th>
                <th>Status</th>
                <th>Login Method</th>
                <th className="right">Portfolio</th>
                <th className="right">Pending</th>
                <th className="right">Balance</th>
                <th className="right">Earnings</th>
                <th className="right">Downloads</th>
                <th>Last Upload</th>
                <th>Last Sync</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => {
                const busy = busyId === a.id || syncingAll;
                return (
                  <tr key={a.id}>
                    <td>
                      <div>{a.label}</div>
                      {a.email_hint && <div className="muted" style={{ fontSize: 11 }}>{a.email_hint}</div>}
                    </td>
                    <td className="muted">{a.contributor_name ?? '—'}</td>
                    <td><StatusPill status={a.status} /></td>
                    <td className="muted nowrap">
                      {a.login_method === 'browser' ? 'Browser profile' : 'Imported cookies'}
                    </td>
                    <td className="right">{formatNumber(a.latest_snapshot?.portfolio_count ?? null)}</td>
                    <td className="right">{formatNumber(a.latest_snapshot?.pending_count ?? null)}</td>
                    <td className="right">{formatNumber(a.latest_snapshot?.balance ?? null)}</td>
                    <td className="right">{formatNumber(a.latest_snapshot?.earnings ?? null)}</td>
                    <td className="right">{formatNumber(a.latest_snapshot?.downloads ?? null)}</td>
                    <td><LastUploadBadge date={a.last_upload_at} thresholdDays={threshold} /></td>
                    <td className="nowrap muted">{formatDate(a.last_sync_at)}</td>
                    <td>
                      <div className="actions">
                        <button className="btn" disabled={busy} onClick={() => onOpenBrowser(a)}>Open Browser</button>
                        <button className="btn primary" disabled={busy} onClick={() => onSync(a)}>Sync</button>
                        <button className="btn" disabled={busy} onClick={() => setCookieModalFor(a)}>Import Cookies</button>
                        <button className="btn" disabled={busy} onClick={() => setShowForm({ kind: 'edit', account: a })}>Edit</button>
                        <button className="btn" disabled={busy} onClick={() => onClearSession(a)}>Delete Session</button>
                        <button className="btn danger" disabled={busy} onClick={() => onDelete(a)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showForm?.kind === 'create' && (
        <AccountForm
          onCancel={() => setShowForm(null)}
          onSubmit={async (input) => {
            await api.createAccount(input);
            setShowForm(null);
            refresh();
            notify('Account created', 'ok');
          }}
        />
      )}
      {showForm?.kind === 'edit' && (
        <AccountForm
          initial={showForm.account}
          onCancel={() => setShowForm(null)}
          onSubmit={async (input) => {
            await api.updateAccount(showForm.account.id, input);
            setShowForm(null);
            refresh();
            notify('Account updated', 'ok');
          }}
        />
      )}
      {cookieModalFor && (
        <ImportCookiesModal
          account={cookieModalFor}
          onClose={() => setCookieModalFor(null)}
          onImported={refresh}
        />
      )}
    </>
  );
}
