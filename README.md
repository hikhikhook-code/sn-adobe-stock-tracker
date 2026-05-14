# SN Adobe Stock Personal Tracker

A **local-only** desktop dashboard for tracking multiple Adobe Stock Contributor accounts.
It opens each account in its own isolated Playwright browser profile, lets you log in
manually (or import cookies for advanced/local use only), reads the public dashboard
numbers, and stores the metrics in a local SQLite database.

> **Security first.** This app does **not** ask for your Adobe password, does **not**
> send cookies or session tokens anywhere, does **not** use Supabase / Vercel / cloud
> storage, and does **not** attempt to bypass CAPTCHA, 2FA, or any Adobe verification
> step. If Adobe asks for manual verification, the app stops and shows
> `Need Manual Login` or `Checkpoint`.

## Features (MVP — matches PRD §11)

- Add / edit / delete multiple Adobe Stock accounts with a custom **Account Label**.
- **Open Browser Login** — a dedicated Playwright Chromium profile per account; you log in manually.
- **Import Cookies Locally** — advanced option to paste a raw `Cookie:` header or a JSON cookie export. Cookies are written into the local browser profile, the textarea is cleared on success, and the cookie content is never displayed again.
- **Sync Account** — opens the contributor dashboard with the saved session and parses portfolio, balance, earnings, downloads, pending review, approved/rejected counts, and submission limit (when visible). Unknown metrics show `Unknown`, never fake numbers.
- **Sync All** — sequential sync of every account with a configurable delay.
- **Dashboard** with totals + a latest-sync table.
- **History** with per-account filter.
- **Export CSV** for accounts and history.
- **Settings** for sync delay, local paths, database backup, and clearing all sessions.

## Tech stack

- Node.js 20+, TypeScript
- Express (loopback-only API on `127.0.0.1:5175`)
- Playwright (Chromium, persistent context per account)
- SQLite via `better-sqlite3`
- React + Vite (dashboard on `127.0.0.1:5174` in dev, served by Express in prod)

## Quick start

```bash
# 1. Install dependencies.
npm install

# 2. Install the Chromium browser used by Playwright (one-time).
npx playwright install chromium

# 3. Run the app in dev mode (Express + Vite at the same time).
npm run dev
# Then open http://127.0.0.1:5174
```

For a production-style run (single Node process serving the built dashboard):

```bash
npm run build
npm start          # opens http://127.0.0.1:5175
```

## Where local data lives

All persistent state lives under `~/.sn-adobe-stock-tracker/` by default:

```
~/.sn-adobe-stock-tracker/
├── tracker.db           # SQLite database (accounts, metric_snapshots, sync_logs, settings)
└── profiles/
    └── account-<id>/    # one Playwright user-data-dir per account
```

Override the location by setting the `SN_ADOBE_DATA_DIR` environment variable.

> Both `profiles/` and `*.db` are in `.gitignore` — they must **never** be committed.

## Database schema

See [`server/db.ts`](./server/db.ts). The tables match PRD §7:

- `accounts(id, label, contributor_name, email_hint, login_method, profile_path, status, notes, last_sync_at, created_at, updated_at)`
- `metric_snapshots(id, account_id, portfolio_count, pending_count, approved_count, rejected_count, balance, earnings, downloads, detected_limit, remaining_limit, raw_snapshot_json, synced_at)`
- `sync_logs(id, account_id, status, message, started_at, finished_at)`
- `settings(key, value)`

## Security policy

- No password fields. Authentication is performed by **you** in the launched browser.
- Cookies are stored only inside a Playwright profile folder on this machine. They are never inserted into SQLite and never returned by the API.
- The logger redacts anything that looks like a cookie, session token, or authorization header before printing.
- The HTTP server binds to `127.0.0.1` only.
- The scraper detects login forms, CAPTCHA, 2FA, and Adobe checkpoint pages and stops sync with an appropriate status.
- `.gitignore` excludes browser profiles, session folders, database files, and `.env*`.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Run server (tsx watch) + client (vite) together |
| `npm run build` | Build both client (Vite) and server (tsc) into `dist/` |
| `npm start` | Run the built server, which also serves the built client |
| `npm run typecheck` | TypeScript no-emit check for client and server |
| `npm run lint` | ESLint over the whole repo |
| `npm test` | Run the small server unit-test suite |

## Out of scope (per PRD §10)

No cloud login, no payments, no Supabase, no Vercel, no team management, no multi-user
access, no real-time charts, no auto-submit, no upload automation, no CAPTCHA/2FA
bypass, no cookie sharing between devices.

## License

MIT
