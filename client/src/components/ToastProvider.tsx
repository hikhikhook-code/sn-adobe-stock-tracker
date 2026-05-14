import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

interface Toast {
  id: number;
  kind: 'ok' | 'danger' | 'info';
  message: string;
}

interface Ctx {
  notify: (message: string, kind?: Toast['kind']) => void;
}

const ToastCtx = createContext<Ctx | null>(null);

export function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, message }]);
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const id = toasts[0].id;
    const timer = setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 4000);
    return () => clearTimeout(timer);
  }, [toasts]);

  return (
    <ToastCtx.Provider value={{ notify }}>
      {children}
      <div>
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'danger' ? 'danger' : t.kind === 'ok' ? 'ok' : ''}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast(): Ctx {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
