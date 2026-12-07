import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type { ToastMessage } from '@/hooks/useToast';
import { cn } from '@/lib/utils';

interface ToastRegionProps {
  toasts: readonly ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="no-print fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const isError = toast.tone === 'error';
        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'animate-enter flex items-start gap-3 rounded-[2px] border border-l-[3px] bg-[var(--bg-surface)] p-4 text-sm shadow-sm',
              isError
                ? 'border-[var(--status-danger-border)] border-l-[var(--status-danger-fg)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]'
                : 'border-[var(--border-hairline)] border-l-[var(--status-confirmed-mark)] text-[var(--ink-primary)]',
            )}
          >
            {isError ? (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger-fg)]"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-confirmed-fg)]"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{toast.title}</p>
              {toast.description ? (
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{toast.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-[2px] p-1 text-[var(--ink-tertiary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
