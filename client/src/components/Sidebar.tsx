import type { Page } from '../App';

interface Props {
  page: Page;
  onChange: (p: Page) => void;
}

const ITEMS: { id: Page; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'history', label: 'History' },
  { id: 'settings', label: 'Settings' },
];

export function Sidebar({ page, onChange }: Props): JSX.Element {
  return (
    <aside className="sidebar">
      <h1>SN Adobe Tracker</h1>
      <nav>
        {ITEMS.map((it) => (
          <button
            key={it.id}
            className={page === it.id ? 'active' : ''}
            onClick={() => onChange(it.id)}
          >
            {it.label}
          </button>
        ))}
      </nav>
    </aside>
  );
}
