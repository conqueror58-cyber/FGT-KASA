import React from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useFinans } from '../context/FinansContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useFinans();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] px-4 py-3 shadow-xl"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {toast.variant === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />}
            {toast.variant === 'error' && <XCircle className="h-4 w-4 text-rose-500 shrink-0" />}
            {toast.variant === 'info' && <Info className="h-4 w-4 text-blue-500 shrink-0" />}
            <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
              {toast.text}
            </span>
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Bildirimi kapat"
            className="rounded-lg p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
