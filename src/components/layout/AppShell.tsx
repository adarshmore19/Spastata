import type { ReactNode } from 'react';
import type { WorkspaceView } from '@/hooks/useSpastataWorkspace';
import { Header } from './Header';

interface AppShellProps {
  children: ReactNode;
  hasResult?: boolean;
  activeView?: WorkspaceView;
}

export function AppShell({ children, hasResult = false, activeView = 'analysis' }: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <Header hasResult={hasResult} activeView={activeView} />
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-8 sm:py-10">
        {children}
      </main>
      <footer className="no-print border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-1.5 px-4 py-4 font-mono-meta text-xs text-[var(--ink-tertiary)] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>
            Every confirmed point is anchored to a verbatim client quote. Unstated details stay
            open.
          </p>
          <p>In-memory session · Zero persistence</p>
        </div>
      </footer>
    </div>
  );
}
