import { useState } from 'react';
import { api, type Account } from '../api';
import { useToast } from './ToastProvider';

interface Props {
  account: Account;
  onClose: () => void;
  onImported: () => void;
}

export function ImportCookiesModal({ account, onClose, onImported }: Props): JSX.Element {
  const [format, setFormat] = useState<'raw' | 'json'>('raw');
  const [input, setInput] = useState('');
  const [targetDomain, setTargetDomain] = useState('adobe.com');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { notify } = useToast();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Import Cookies — {account.label}</h3>
        <p className="muted" style={{ fontSize: 12 }}>
          Cookies are stored only inside this account&apos;s local browser profile. They are
          never sent to any cloud service and will not be displayed again after import.
        </p>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!ack) {
              setErr('Please confirm the local-only usage checkbox.');
              return;
            }
            if (!input.trim()) {
              setErr('Cookie input is empty.');
              return;
            }
            setBusy(true);
            setErr(null);
            try {
              const r = await api.importCookies(account.id, {
                input,
                format,
                target_domain: targetDomain,
                acknowledged: true,
              });
              setInput(''); // PRD: clear textarea after import.
              notify(`${r.message} (${r.count} cookies)`, 'ok');
              onImported();
              onClose();
            } catch (err2) {
              setErr((err2 as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Cookie Format
            <select value={format} onChange={(e) => setFormat(e.target.value as 'raw' | 'json')}>
              <option value="raw">Raw Cookie Header</option>
              <option value="json">JSON Cookie Export</option>
            </select>
          </label>
          <label>
            Target Domain
            <input value={targetDomain} onChange={(e) => setTargetDomain(e.target.value)} />
          </label>
          <label>
            Cookie Input
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                format === 'raw'
                  ? 'name1=value1; name2=value2; ...'
                  : '[{"name":"...", "value":"...", "domain":".adobe.com", ...}]'
              }
            />
          </label>
          <div className="form checkbox">
            <input
              id="cookie-ack"
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
            />
            <label htmlFor="cookie-ack" style={{ display: 'inline', color: 'inherit' }}>
              I confirm these cookies are for local use only. They will be imported into the
              browser profile for <b>{account.label}</b>, not sent to any server, and not
              shown again after import.
            </label>
          </div>
          {err && <div className="status danger" style={{ alignSelf: 'flex-start' }}>{err}</div>}
          <div className="row">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy || !ack}>
              {busy ? 'Importing…' : 'Import cookies'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
