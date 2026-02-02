import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info';

export type ToastInput = {
  type: ToastType;
  title: string;
  message?: string;
  durationMs?: number;
};

type Toast = ToastInput & {
  id: string;
};

type ToastApi = {
  show: (t: ToastInput) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

const ICONS: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle2 size={18} className="text-emerald-600" />,
  error: <AlertCircle size={18} className="text-red-600" />,
  info: <Info size={18} className="text-blue-600" />,
};

const COLORS: Record<ToastType, { bg: string; border: string; title: string; text: string }> = {
  success: { bg: 'bg-emerald-50', border: 'border-emerald-200', title: 'text-emerald-900', text: 'text-emerald-800' },
  error: { bg: 'bg-red-50', border: 'border-red-200', title: 'text-red-900', text: 'text-red-800' },
  info: { bg: 'bg-blue-50', border: 'border-blue-200', title: 'text-blue-900', text: 'text-blue-800' },
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Record<string, number>>({});
  const lastShown = useRef<{ key: string; at: number } | null>(null);

  const dismiss = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
    if (timers.current[id]) {
      window.clearTimeout(timers.current[id]);
      delete timers.current[id];
    }
  }, []);

  const show = useCallback((input: ToastInput) => {
    // Dev StrictMode can cause some handlers/updaters to be invoked twice.
    // Dedupe identical toasts shown within a short window.
    const key = `${input.type}|${input.title}|${input.message ?? ''}`;
    const now = Date.now();
    if (lastShown.current && lastShown.current.key === key && now - lastShown.current.at < 600) {
      return;
    }
    lastShown.current = { key, at: now };

    const id = uid();
    const toast: Toast = { id, durationMs: 3500, ...input };
    setToasts(prev => [toast, ...prev].slice(0, 4));

    const timeout = window.setTimeout(() => dismiss(id), toast.durationMs ?? 3500);
    timers.current[id] = timeout;
  }, [dismiss]);

  const api = useMemo<ToastApi>(() => ({
    show,
    success: (title, message) => show({ type: 'success', title, message }),
    error: (title, message) => show({ type: 'error', title, message, durationMs: 6000 }),
    info: (title, message) => show({ type: 'info', title, message }),
  }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}

      {/* Toast viewport */}
      <div className="fixed top-4 right-4 z-[200] space-y-3 w-[92vw] max-w-sm">
        {toasts.map(t => {
          const c = COLORS[t.type];
          return (
            <div
              key={t.id}
              className={`${c.bg} ${c.border} border shadow-lg rounded-2xl px-4 py-3 flex gap-3 items-start animate-in fade-in slide-in-from-top-2 duration-200`}
              role="status"
            >
              <div className="mt-0.5">{ICONS[t.type]}</div>
              <div className="flex-1 min-w-0">
                <div className={`text-sm font-black ${c.title}`}>{t.title}</div>
                {t.message ? <div className={`text-xs font-bold mt-0.5 ${c.text}`}>{t.message}</div> : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="text-gray-400 hover:text-gray-900 transition-colors p-1 -mr-1"
                aria-label="Dismiss"
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

