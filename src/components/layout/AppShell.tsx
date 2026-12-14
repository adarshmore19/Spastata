import type { ReactNode } from 'react';
import { LogOut, RotateCcw, Sparkles } from 'lucide-react';
import type { WorkspaceView } from '@/hooks/useSpastataWorkspace';
import type { GlobalSearchResult, UserProfile, WorkspaceNotification } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Header, type AppNavSection } from './Header';

interface AppShellProps {
  children: ReactNode;
  hasResult?: boolean;
  activeView?: WorkspaceView;
  profile?: UserProfile | null;
  activeNav?: AppNavSection;
  notifications?: readonly WorkspaceNotification[];
  onRefreshNotifications?: () => Promise<void>;
  onMarkNotificationRead?: (id: string) => Promise<void>;
  onGlobalSearch?: (query: string) => Promise<GlobalSearchResult[]>;
  onSelectSearchResult?: (result: GlobalSearchResult) => void;
  onSelectNav?: (section: AppNavSection) => void;
  onOpenAuth?: () => void;
  onTryDemo?: () => void;
  onResetDemo?: () => void;
  onExitDemo?: () => void;
  demoBusy?: boolean;
}

export function AppShell({
  children,
  hasResult = false,
  activeView = 'analysis',
  profile = null,
  activeNav = 'overview',
  notifications,
  onRefreshNotifications,
  onMarkNotificationRead,
  onGlobalSearch,
  onSelectSearchResult,
  onSelectNav,
  onOpenAuth,
  onTryDemo,
  onResetDemo,
  onExitDemo,
  demoBusy = false,
}: AppShellProps) {
  const personaLabel =
    profile?.demoPersona === 'agency'
      ? 'Agency Demo'
      : profile?.demoPersona === 'client'
        ? 'Client Demo'
        : 'Freelancer Demo';

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[2px] focus:bg-[var(--ink-primary)] focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-[var(--bg-surface)]"
      >
        Skip to main content
      </a>
      <Header
        hasResult={hasResult}
        activeView={activeView}
        profile={profile}
        activeNav={activeNav}
        notifications={notifications}
        onRefreshNotifications={onRefreshNotifications}
        onMarkNotificationRead={onMarkNotificationRead}
        onGlobalSearch={onGlobalSearch}
        onSelectSearchResult={onSelectSearchResult}
        onSelectNav={onSelectNav}
        onOpenAuth={onOpenAuth}
      />
      {profile?.isDemo ? (
        <div
          role="region"
          aria-label="Demo environment status"
          className="no-print border-b border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)]"
        >
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-8">
            <div className="flex flex-wrap items-center gap-2 text-[var(--status-unclear-fg)]">
              <span className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-meta text-[10px] font-semibold tracking-wider uppercase">
                Demo Environment
              </span>
              <span className="font-medium">
                {personaLabel} · {profile.displayName}
              </span>
              <span className="text-[var(--ink-secondary)]">
                Fictional workspace isolated from real user accounts.
              </span>
            </div>
            <div className="flex items-center gap-2">
              {onResetDemo ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={demoBusy}
                  onClick={onResetDemo}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{demoBusy ? 'Resetting...' : 'Reset Demo'}</span>
                </Button>
              ) : null}
              {onExitDemo ? (
                <Button type="button" size="sm" variant="ghost" onClick={onExitDemo}>
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exit Demo</span>
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : !profile && onTryDemo ? (
        <div className="no-print border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs sm:px-8">
            <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
              Explore Freelancer, Agency, and Client Portal workflows with no account registration.
            </p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 text-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
              onClick={onTryDemo}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Try Demo</span>
            </Button>
          </div>
        </div>
      ) : null}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 focus:outline-none sm:px-8 sm:py-10"
      >
        {children}
      </main>
      <footer className="no-print border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-1.5 px-4 py-4 font-mono-meta text-xs text-[var(--ink-tertiary)] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>
            Every confirmed point is anchored to a verbatim client quote. Unstated details stay
            open.
          </p>
          <p>
            {profile?.isDemo
              ? 'Demo Environment · Isolated fictional workspace (no production writes)'
              : profile
                ? 'Workspace mode · Projects save only on explicit save'
                : 'In-memory session · Zero persistence'}
          </p>
        </div>
      </footer>
    </div>
  );
}
