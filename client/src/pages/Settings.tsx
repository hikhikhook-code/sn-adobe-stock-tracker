import { useEffect, useState } from 'react';
import { api, exportUrls } from '../api';
import { useToast } from '../components/ToastProvider';

export function Settings(): JSX.Element {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof api.getSettings>> | null>(null);
  const [syncDelay, setSyncDelay] = useState(2000);
  const [uploadThreshold, setUploadThreshold] = useState(7);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  const load = () => {
    api.getSettings()
      .then((s) => {
        setSettings(s);
        setSyncDelay(s.sync_delay_ms);
        setUploadThreshold(s.upload_threshold_days);
      })
      .catch((e) => setErr((e as Error).message));
  };

  useEffect(load, []);

  if (err) return <div className="card status danger">{err}</div>;
  if (!settings) return <div className="empty">Loading…</div>;

  const onSaveDelay = async () => {
    setBusy(true);
    try {
      await api.setSyncDelay(syncDelay);
      notify('Sync delay saved', 'ok');
      load();
    } catch (e) {
      notify((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const onSaveThreshold = async () => {
    setBusy(true);
    try {
      await api.setUploadThresholdDays(uploadThreshold);
      notify('Upload threshold saved', 'ok');
      load();
    } catch (e) {
      notify((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const onClearAllSessions = async () => {
    if (!window.confirm('Delete ALL local browser sessions? You will need to log in again to every account.')) return;
    setBusy(true);
    try {
      const r = await api.clearAllSessions();
      notify(`Cleared sessions for ${r.cleared} account(s).`, 'ok');
    } catch (e) {
      notify((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2>Settings</h2>

      <h3>Sync</h3>
      <div className="card">
        <div className="form">
          <label>
            Delay between accounts in &ldquo;Sync All&rdquo; (ms)
            <input
              type="number"
              min={0}
              max={60000}
              value={syncDelay}
              onChange={(e) => setSyncDelay(Number(e.target.value))}
            />
          </label>
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={onSaveDelay}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>

      <h3>Upload Reminder</h3>
      <div className="card">
        <div className="form">
          <label>
            Show red badge when last upload is older than (days)
            <input
              type="number"
              min={1}
              max={365}
              value={uploadThreshold}
              onChange={(e) => setUploadThreshold(Number(e.target.value))}
            />
            <span className="muted" style={{ fontSize: 11 }}>
              Default is 7 days. Accounts with a last upload older than this will be highlighted on the Dashboard and Accounts page.
            </span>
          </label>
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={onSaveThreshold}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>

      <h3>Local Storage</h3>
      <div className="card">
        <div className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>
          <div>Data dir: <code>{settings.paths.data_dir}</code></div>
          <div>Profiles dir: <code>{settings.paths.profiles_dir}</code></div>
          <div>Database: <code>{settings.paths.db_path}</code></div>
        </div>
        <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
          <a className="btn" href={exportUrls.backupDb} download>Export database backup</a>
          <button className="btn danger" disabled={busy} onClick={onClearAllSessions}>
            Clear all local sessions
          </button>
        </div>
      </div>

      <h3>Security</h3>
      <div className="card">
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 13 }}>
          <li>The app never stores Adobe passwords.</li>
          <li>Cookies live only in this machine&apos;s browser profile folders, never in SQLite, never in any cloud service.</li>
          <li>Cookie / authorization / session values are redacted from logs.</li>
          <li>If Adobe shows CAPTCHA, 2FA, or any checkpoint, sync stops and the status becomes <i>Need Manual Login</i> or <i>Checkpoint</i> — the app never tries to bypass it.</li>
        </ul>
      </div>
    </>
  );
}
