export type LoginMethod = 'browser' | 'cookies';

export type LoginStatus =
  | 'Logged In'
  | 'Need Login'
  | 'Need Manual Login'
  | 'Expired'
  | 'Checkpoint'
  | 'Sync Failed'
  | 'Unknown';

export interface MetricSnapshot {
  id: number;
  account_id: number;
  portfolio_count: number | null;
  pending_count: number | null;
  approved_count: number | null;
  rejected_count: number | null;
  balance: number | null;
  earnings: number | null;
  downloads: number | null;
  detected_limit: number | null;
  remaining_limit: number | null;
  last_upload_at: string | null;
  raw_snapshot_json: string | null;
  synced_at: string;
}

export interface Account {
  id: number;
  label: string;
  contributor_name: string | null;
  email_hint: string | null;
  login_method: LoginMethod;
  profile_path: string | null;
  status: LoginStatus;
  notes: string | null;
  last_sync_at: string | null;
  last_upload_at: string | null;
  created_at: string;
  updated_at: string;
  latest_snapshot: MetricSnapshot | null;
}

export interface SyncResult {
  account_id: number;
  status: LoginStatus;
  message: string;
  snapshot_id: number | null;
}

export interface SyncLog {
  id: number;
  account_id: number;
  status: string;
  message: string | null;
  started_at: string;
  finished_at: string | null;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    let msg = `Request failed: ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as unknown as T;
  return res.json() as Promise<T>;
}

export const api = {
  listAccounts(): Promise<{ accounts: Account[] }> {
    return request('/api/accounts');
  },
  createAccount(input: {
    label: string;
    contributor_name?: string | null;
    email_hint?: string | null;
    login_method: LoginMethod;
    notes?: string | null;
  }): Promise<{ account: Account }> {
    return request('/api/accounts', { method: 'POST', body: JSON.stringify(input) });
  },
  updateAccount(id: number, input: Partial<{
    label: string;
    contributor_name: string | null;
    email_hint: string | null;
    login_method: LoginMethod;
    notes: string | null;
    last_upload_at: string | null;
  }>): Promise<{ account: Account }> {
    return request(`/api/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
  },
  deleteAccount(id: number): Promise<void> {
    return request(`/api/accounts/${id}`, { method: 'DELETE' });
  },
  clearSession(id: number): Promise<{ ok: true }> {
    return request(`/api/accounts/${id}/session/clear`, { method: 'POST' });
  },
  openBrowser(id: number): Promise<{ ok: true; profile_path: string }> {
    return request(`/api/accounts/${id}/open-browser`, { method: 'POST' });
  },
  importCookies(
    id: number,
    body: { input: string; format: 'raw' | 'json'; target_domain?: string; acknowledged: boolean },
  ): Promise<{ ok: true; message: string; count: number }> {
    return request(`/api/accounts/${id}/cookies/import`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  syncAccount(id: number): Promise<{ result: SyncResult }> {
    return request(`/api/sync/account/${id}`, { method: 'POST' });
  },
  syncAll(delayMs: number): Promise<{ results: SyncResult[] }> {
    return request('/api/sync/all', {
      method: 'POST',
      body: JSON.stringify({ delay_ms: delayMs }),
    });
  },
  listSnapshots(accountId?: number): Promise<{ snapshots: MetricSnapshot[] }> {
    const q = accountId ? `?account_id=${accountId}` : '';
    return request(`/api/history/snapshots${q}`);
  },
  listLogs(accountId?: number): Promise<{ logs: SyncLog[] }> {
    const q = accountId ? `?account_id=${accountId}` : '';
    return request(`/api/history/logs${q}`);
  },
  getSettings(): Promise<{
    settings: { key: string; value: string }[];
    paths: { data_dir: string; profiles_dir: string; db_path: string };
    sync_delay_ms: number;
    upload_threshold_days: number;
  }> {
    return request('/api/settings');
  },
  setSyncDelay(value: number): Promise<{ ok: true }> {
    return request('/api/settings/sync_delay_ms', {
      method: 'PUT',
      body: JSON.stringify({ value }),
    });
  },
  setUploadThresholdDays(value: number): Promise<{ ok: true }> {
    return request('/api/settings/upload_threshold_days', {
      method: 'PUT',
      body: JSON.stringify({ value }),
    });
  },
  clearAllSessions(): Promise<{ ok: true; cleared: number }> {
    return request('/api/settings/sessions/clear-all', { method: 'POST' });
  },
};

export const exportUrls = {
  accountsCsv: '/api/export/accounts.csv',
  historyCsv: (accountId?: number) =>
    accountId ? `/api/export/history.csv?account_id=${accountId}` : '/api/export/history.csv',
  backupDb: '/api/settings/backup.db',
};
