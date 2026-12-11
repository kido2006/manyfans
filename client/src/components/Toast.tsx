import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useStore();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-16 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? AlertCircle : Info;
        const style =
          t.tone === 'success'
            ? 'border-emerald-200 bg-white text-neutral-900'
            : t.tone === 'error'
            ? 'border-rose-200 bg-rose-50 text-rose-950'
            : 'border-neutral-200 bg-white text-neutral-900';
        const iconColor =
          t.tone === 'success'
            ? 'text-emerald-600'
            : t.tone === 'error'
            ? 'text-rose-600'
            : 'text-[#0066FF]';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-lg shadow-black/8 text-sm ${style}`}
          >
            <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${iconColor}`} />
            <p className="flex-1 leading-snug text-[13px]">{t.message}</p>
            <button
              onClick={() => dismissToast(t.id)}
              className="text-neutral-400 hover:text-neutral-700 p-0.5 rounded"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
