import { useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './pages/Dashboard';
import { Accounts } from './pages/Accounts';
import { History } from './pages/History';
import { Settings } from './pages/Settings';
import { ToastProvider } from './components/ToastProvider';

export type Page = 'dashboard' | 'accounts' | 'history' | 'settings';

export default function App(): JSX.Element {
  const [page, setPage] = useState<Page>(() => {
    const hash = window.location.hash.replace('#', '');
    if (hash === 'accounts' || hash === 'history' || hash === 'settings') return hash;
    return 'dashboard';
  });

  useEffect(() => {
    window.location.hash = page;
  }, [page]);

  return (
    <ToastProvider>
      <div className="app">
        <Sidebar page={page} onChange={setPage} />
        <main className="main">
          {page === 'dashboard' && <Dashboard onNavigate={setPage} />}
          {page === 'accounts' && <Accounts />}
          {page === 'history' && <History />}
          {page === 'settings' && <Settings />}
        </main>
      </div>
    </ToastProvider>
  );
}
