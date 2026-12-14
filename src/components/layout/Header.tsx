import { Cloud, Lock, LogIn, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GlobalSearchBar } from '@/components/workspace/GlobalSearchBar';
import { NotificationCenter } from '@/components/workspace/NotificationCenter';
import type { WorkspaceView } from '@/hooks/useSpastataWorkspace';
import type { GlobalSearchResult, UserProfile, WorkspaceNotification } from '@/lib/types';
import { cn } from '@/lib/utils';

export type AppNavSection = 'overview' | 'projects' | 'recent_activity' | 'shared' | 'settings';

interface HeaderProps {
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
}

const VIEW_LABELS: Record<WorkspaceView, string> = {
  analysis: '01 · Analysis & Quotes',
  brief: '02 · Project Brief',
  deliverables: '03 · Deliverables',
  questions: '04 · Client Questions',
  reply: '05 · Client Reply',
};

const AUTH_NAV_ITEMS: ReadonlyArray<{ id: AppNavSection; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'projects', label: 'Projects' },
  { id: 'recent_activity', label: 'Recent activity' },
  { id: 'shared', label: 'Shared with me' },
  { id: 'settings', label: 'Settings' },
];

export function Header({
  hasResult = false,
  activeView = 'analysis',
  profile = null,
  activeNav = 'overview',
  notifications = [],
  onRefreshNotifications,
  onMarkNotificationRead,
  onGlobalSearch,
  onSelectSearchResult,
  onSelectNav,
  onOpenAuth,
}: HeaderProps) {
  const isAuthenticated = Boolean(profile);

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
            <span className="hidden border-l border-[var(--border-hairline)] pl-3 font-mono-meta text-[11px] tracking-wider text-[var(--ink-tertiary)] uppercase lg:inline">
              Scope Proofing Bench
            </span>
          </div>
        </div>

        {isAuthenticated && onSelectNav ? (
          <nav aria-label="Workspace navigation" className="hidden items-center gap-1 md:flex">
            {AUTH_NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={cn(
                  'cursor-pointer rounded-[2px] px-2.5 py-1.5 text-xs font-medium transition-colors',
                  activeNav === item.id
                    ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]',
                )}
              >
                {item.label}
              </button>
            ))}
          </nav>
        ) : null}

        <div className="flex items-center gap-3">
          {hasResult && (!isAuthenticated || activeNav === 'overview') ? (
            <span className="hidden font-mono-meta text-xs text-[var(--ink-secondary)] xl:inline">
              {VIEW_LABELS[activeView]}
            </span>
          ) : null}

          {isAuthenticated && profile ? (
            <div className="flex items-center gap-2">
              {onGlobalSearch && onSelectSearchResult ? (
                <div className="hidden lg:block">
                  <GlobalSearchBar
                    onSearch={onGlobalSearch}
                    onSelectResult={onSelectSearchResult}
                  />
                </div>
              ) : null}
              {onRefreshNotifications && onMarkNotificationRead ? (
                <NotificationCenter
                  notifications={notifications}
                  onRefresh={onRefreshNotifications}
                  onMarkRead={onMarkNotificationRead}
                />
              ) : null}
              <div
                title="Saved projects persist in PostgreSQL with owner-level isolation"
                className="inline-flex items-center gap-1.5 border border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] px-2.5 py-1.5 font-mono-meta text-xs text-[var(--status-confirmed-fg)]"
              >
                <Cloud className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">Persistent workspace</span>
              </div>
              {onSelectNav ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onSelectNav('settings')}
                  aria-label="Account settings"
                >
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="max-w-[110px] truncate">{profile.displayName}</span>
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <div
                title="Requests stay in browser memory only and are never saved"
                className="inline-flex items-center gap-2 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono-meta text-xs text-[var(--ink-secondary)]"
              >
                <Lock className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Stateless session</span>
              </div>
              {onOpenAuth ? (
                <Button type="button" size="sm" variant="outline" onClick={onOpenAuth}>
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign in</span>
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>

      {isAuthenticated && onSelectNav ? (
        <nav
          aria-label="Mobile workspace navigation"
          className="flex flex-wrap gap-1 border-t border-[var(--border-hairline)] px-4 py-2 md:hidden"
        >
          {AUTH_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectNav(item.id)}
              className={cn(
                'cursor-pointer rounded-[2px] px-2 py-1 text-xs font-medium',
                activeNav === item.id
                  ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'text-[var(--ink-secondary)]',
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
