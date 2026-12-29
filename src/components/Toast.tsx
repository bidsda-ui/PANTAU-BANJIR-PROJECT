import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-5 right-5 z-50 animate-bd-modal"
    >
      <div
        className={`flex items-center gap-3 px-4 py-3 rounded-md border text-sm font-medium shadow-sm ${
          isError
            ? 'bg-white border-red-200 text-red-700'
            : 'bg-slate-900 border-slate-800 text-white'
        }`}
      >
        {isError ? (
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
        )}
        <span className="max-w-xs leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pemberitahuan"
          className={`p-0.5 rounded transition-colors cursor-pointer ${
            isError ? 'hover:bg-red-50 text-red-500' : 'hover:bg-slate-800 text-slate-400'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
