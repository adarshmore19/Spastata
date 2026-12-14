import { useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { WorkspaceNotification } from '@/lib/types';

interface NotificationCenterProps {
  notifications: readonly WorkspaceNotification[];
  onRefresh: () => Promise<void>;
  onMarkRead: (id: string) => Promise<void>;
}

export function NotificationCenter({
  notifications,
  onRefresh,
  onMarkRead,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="relative">
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`Notifications (${unreadCount} unread)`}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void onRefresh();
        }}
      >
        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
        {unreadCount > 0 ? <Badge variant="confirmed">{unreadCount}</Badge> : null}
      </Button>

      {open ? (
        <div
          role="region"
          aria-label="Notification centre"
          className="paper-sheet absolute right-0 z-40 mt-2 w-80 max-w-[90vw] rounded-[4px] border border-[var(--border-strong)] p-3 shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
            <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
              Notifications ({notifications.length})
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Close
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--ink-tertiary)]">
              No notifications yet.
            </p>
          ) : (
            <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-[2px] border p-2.5 text-xs ${
                    n.read
                      ? 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] opacity-75'
                      : 'border-[var(--accent-primary)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-[var(--ink-primary)]">{n.title}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">{n.message}</p>
                    </div>
                    {!n.read ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Mark notification read: ${n.title}`}
                        onClick={() => void onMarkRead(n.id)}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
