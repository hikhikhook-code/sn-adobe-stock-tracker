import { useState } from 'react';
import type { Account, LoginMethod } from '../api';

interface Props {
  initial?: Account;
  onCancel: () => void;
  onSubmit: (input: {
    label: string;
    contributor_name: string | null;
    email_hint: string | null;
    login_method: LoginMethod;
    notes: string | null;
    last_upload_at?: string | null;
  }) => Promise<void>;
}

export function AccountForm({ initial, onCancel, onSubmit }: Props): JSX.Element {
  const [label, setLabel] = useState(initial?.label ?? '');
  const [contributorName, setContributorName] = useState(initial?.contributor_name ?? '');
  const [emailHint, setEmailHint] = useState(initial?.email_hint ?? '');
  const [loginMethod, setLoginMethod] = useState<LoginMethod>(
    initial?.login_method ?? 'browser',
  );
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [lastUploadAt, setLastUploadAt] = useState(initial?.last_upload_at ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{initial ? 'Edit Account' : 'Add Account'}</h3>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!label.trim()) {
              setErr('Account label is required.');
              return;
            }
            setErr(null);
            setBusy(true);
            try {
              await onSubmit({
                label: label.trim(),
                contributor_name: contributorName.trim() || null,
                email_hint: emailHint.trim() || null,
                login_method: loginMethod,
                notes: notes.trim() || null,
                // Only send last_upload_at on edit, so we don't accidentally
                // submit it to the create endpoint (which does not accept it).
                ...(initial ? { last_upload_at: lastUploadAt.trim() || null } : {}),
              });
            } catch (e2) {
              setErr((e2 as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Account Label *
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Akun Utama, Vector 1"
              required
            />
          </label>
          <label>
            Contributor Name (optional)
            <input
              value={contributorName}
              onChange={(e) => setContributorName(e.target.value)}
              placeholder="Filled automatically after sync"
            />
          </label>
          <label>
            Email Hint (optional)
            <input
              value={emailHint}
              onChange={(e) => setEmailHint(e.target.value)}
              placeholder="sha***@gmail.com"
            />
          </label>
          <label>
            Login Method
            <select
              value={loginMethod}
              onChange={(e) => setLoginMethod(e.target.value as LoginMethod)}
            >
              <option value="browser">Open Browser Login</option>
              <option value="cookies">Import Cookies Locally</option>
            </select>
          </label>
          <label>
            Notes (optional)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {initial && (
            <label>
              Last Upload Date (optional override)
              <input
                type="date"
                value={lastUploadAt}
                onChange={(e) => setLastUploadAt(e.target.value)}
              />
              <span className="muted" style={{ fontSize: 11 }}>
                Set manually if the scraper can’t detect it. Used for the &gt;{' '}
                N-days &ldquo;upload overdue&rdquo; warning.
              </span>
            </label>
          )}
          {err && <div className="status danger" style={{ alignSelf: 'flex-start' }}>{err}</div>}
          <div className="row">
            <button type="button" className="btn" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? 'Saving…' : initial ? 'Save changes' : 'Create account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
