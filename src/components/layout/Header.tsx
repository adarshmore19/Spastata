import { Lock } from 'lucide-react';
import type { WorkspaceView } from '@/hooks/useSpastataWorkspace';

interface HeaderProps {
  hasResult?: boolean;
  activeView?: WorkspaceView;
}

const VIEW_LABELS: Record<WorkspaceView, string> = {
  analysis: '01 · Analysis & Quotes',
  brief: '02 · Project Brief',
  deliverables: '03 · Deliverables',
  questions: '04 · Client Questions',
  reply: '05 · Client Reply',
};

export function Header({ hasResult = false, activeView = 'analysis' }: HeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex items-center gap-3.5">
          <div
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center border border-[var(--ink-primary)] bg-[var(--bg-surface)]"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M2.5 3.5H7.5M2.5 8H13.5M2.5 12.5H10" stroke="#141413" strokeWidth="1.5" />
              <rect x="10.5" y="2" width="3" height="3" fill="#C43B27" />
            </svg>
          </div>
          <div className="flex items-baseline gap-3">
            <span className="font-display text-xl font-medium tracking-tight text-[var(--ink-primary)]">
              Spastata
            </span>
            <span className="hidden border-l border-[var(--border-hairline)] pl-3 font-mono-meta text-[11px] tracking-wider text-[var(--ink-tertiary)] uppercase sm:inline">
              Scope Proofing Bench
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {hasResult ? (
            <span className="hidden font-mono-meta text-xs text-[var(--ink-secondary)] md:inline">
              {VIEW_LABELS[activeView]}
            </span>
          ) : null}

          <div
            title="Requests stay in browser memory only and are never saved"
            className="inline-flex items-center gap-2 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono-meta text-xs text-[var(--ink-secondary)]"
          >
            <Lock className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Stateless session</span>
          </div>
        </div>
      </div>
    </header>
  );
}
