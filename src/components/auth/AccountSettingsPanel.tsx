import { useState } from 'react';
import { LogOut, Save, Trash2, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AuthController } from '@/hooks/useAuthSession';

interface AccountSettingsPanelProps {
  auth: AuthController;
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

export function AccountSettingsPanel({ auth, onNotify }: AccountSettingsPanelProps) {
  const [displayName, setDisplayName] = useState(auth.profile?.displayName ?? '');
  const [avatarUrl, setAvatarUrl] = useState(auth.profile?.avatarUrl ?? '');
  const [confirmDelete, setConfirmDelete] = useState('');
  const [busy, setBusy] = useState(false);

  if (!auth.profile) return null;

  async function handleSaveProfile(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await auth.updateProfile({
        displayName: displayName.trim(),
        avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
      });
      onNotify('Account profile saved');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update profile', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount(event: React.FormEvent) {
    event.preventDefault();
    if (confirmDelete.trim() !== 'DELETE') {
      onNotify('Type DELETE to confirm account removal', 'error');
      return;
    }
    setBusy(true);
    try {
      await auth.deleteAccount();
      onNotify('Account and owned workspaces deleted');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete account', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Account settings" className="mx-auto max-w-3xl space-y-6">
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
              Account &amp; Retention
            </p>
            <h2 className="font-display mt-0.5 text-xl font-medium text-[var(--ink-primary)]">
              Workspace profile
            </h2>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => (auth.profile?.isDemo ? auth.exitDemo() : void auth.signOut())}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{auth.profile.isDemo ? 'Exit demo' : 'Sign out'}</span>
          </Button>
        </div>

        {auth.profile.isDemo ? (
          <div
            role="note"
            className="mt-4 rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] p-4 text-sm text-[var(--status-unclear-fg)]"
          >
            <p className="font-medium">Public Demo Environment Restrictions</p>
            <p className="mt-1 text-xs leading-relaxed">
              This is a sandboxed fictional demo account ({auth.profile.displayName}). Profile
              updates, credential changes, external third-party integrations, and permanent deletion
              of seeded accounts or projects are enforced as disabled on the server.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={auth.demoBusy}
                onClick={() => void auth.resetDemo()}
              >
                Reset Demo Data
              </Button>
              <Button type="button" size="sm" onClick={() => auth.exitDemo()}>
                Exit Demo
              </Button>
            </div>
          </div>
        ) : null}

        <dl className="mt-4 grid grid-cols-1 gap-3 border-b border-[var(--border-hairline)] pb-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="font-mono-meta text-[10px] text-[var(--ink-tertiary)] uppercase">
              User ID
            </dt>
            <dd className="mt-1 font-mono-meta text-[var(--ink-primary)]">{auth.profile.id}</dd>
          </div>
          <div>
            <dt className="font-mono-meta text-[10px] text-[var(--ink-tertiary)] uppercase">
              Email
            </dt>
            <dd className="mt-1 font-medium text-[var(--ink-primary)]">{auth.profile.email}</dd>
          </div>
          <div>
            <dt className="font-mono-meta text-[10px] text-[var(--ink-tertiary)] uppercase">
              Member since
            </dt>
            <dd className="mt-1 font-mono-meta text-[var(--ink-primary)]">
              {new Date(auth.profile.createdAt).toLocaleDateString()}
            </dd>
          </div>
        </dl>

        {auth.profile.isDemo ? null : (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="profile-display-name" className="text-xs font-medium">
                  Display name
                </label>
                <Input
                  id="profile-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="profile-avatar-url" className="text-xs font-medium">
                  Profile image URL (optional)
                </label>
                <Input
                  id="profile-avatar-url"
                  type="url"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono-meta text-[11px] text-[var(--status-confirmed-fg)]">
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Authenticated workspace access active</span>
              </span>
              <Button type="submit" size="sm" disabled={busy}>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save profile</span>
              </Button>
            </div>
          </form>
        )}
      </div>

      {auth.profile.isDemo ? null : (
        <div className="paper-sheet rounded-[4px] border border-[var(--status-danger-border)] p-6">
          <h3 className="font-display text-lg font-medium text-[var(--status-danger-fg)]">
            Delete account &amp; owned projects
          </h3>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Permanently deletes your profile, owned projects, saved analyses, immutable brief
            versions, share links, and client submissions. This cannot be undone.
          </p>

          <form
            onSubmit={(e) => void handleDeleteAccount(e)}
            className="mt-4 flex flex-wrap items-end gap-3"
          >
            <div className="space-y-1">
              <label htmlFor="confirm-delete-account" className="text-xs font-medium">
                Type DELETE to confirm
              </label>
              <Input
                id="confirm-delete-account"
                value={confirmDelete}
                onChange={(e) => setConfirmDelete(e.target.value)}
                placeholder="DELETE"
                className="w-44"
              />
            </div>
            <Button type="submit" variant="destructive" size="sm" disabled={busy}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete account permanently</span>
            </Button>
          </form>
        </div>
      )}
    </section>
  );
}
