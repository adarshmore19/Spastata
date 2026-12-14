import { useEffect, useRef, useState } from 'react';
import { KeyRound, Lock, Mail, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AuthController } from '@/hooks/useAuthSession';
import { cn } from '@/lib/utils';

type AuthMode = 'signin' | 'signup' | 'recovery';

interface AuthModalProps {
  open: boolean;
  auth: AuthController;
  onClose: () => void;
}

export function AuthModal({ open, auth, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    emailInputRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      let ok = false;
      if (mode === 'signin') {
        ok = await auth.signIn(email, password);
        if (ok) onClose();
      } else if (mode === 'signup') {
        ok = await auth.signUp(email, password, displayName);
        if (ok && auth.accessToken) onClose();
      } else {
        await auth.sendPasswordRecovery(email);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <div className="paper-sheet w-full max-w-md rounded-[4px] border border-[var(--border-strong)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
              Optional Mode B Account
            </p>
            <h2
              id="auth-dialog-title"
              className="font-display mt-0.5 text-xl font-medium text-[var(--ink-primary)]"
            >
              {mode === 'signin'
                ? 'Sign in to workspaces'
                : mode === 'signup'
                  ? 'Create workspace account'
                  : 'Recover password'}
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Close auth dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="mt-4 flex gap-1 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1">
          {(
            [
              { id: 'signin', label: 'Sign in' },
              { id: 'signup', label: 'Register' },
              { id: 'recovery', label: 'Reset password' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                auth.clearMessages();
              }}
              className={cn(
                'flex-1 cursor-pointer rounded-[2px] px-2.5 py-1.5 text-xs font-medium transition-colors',
                mode === item.id
                  ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {!auth.isConfigured ? (
          <div
            role="status"
            className="mt-4 rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] p-3 text-xs text-[var(--status-unclear-fg)]"
          >
            Supabase Auth is not configured in this environment (`VITE_SUPABASE_URL` /
            `VITE_SUPABASE_ANON_KEY`). Anonymous Mode A remains fully functional without an account.
          </div>
        ) : null}

        {auth.authError ? (
          <div
            role="alert"
            className="mt-4 rounded-[2px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger-fg)]"
          >
            {auth.authError}
          </div>
        ) : null}

        {auth.authNotice ? (
          <div
            role="status"
            className="mt-4 rounded-[2px] border border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] p-3 text-xs text-[var(--status-confirmed-fg)]"
          >
            {auth.authNotice}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
          {mode === 'signup' ? (
            <div className="space-y-1">
              <label htmlFor="auth-display-name" className="text-xs font-medium">
                Display name
              </label>
              <Input
                id="auth-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Adarsh More"
              />
            </div>
          ) : null}

          <div className="space-y-1">
            <label htmlFor="auth-email" className="text-xs font-medium">
              Email address
            </label>
            <Input
              ref={emailInputRef}
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@studio.com"
            />
          </div>

          {mode !== 'recovery' ? (
            <div className="space-y-1">
              <label htmlFor="auth-password" className="text-xs font-medium">
                Password
              </label>
              <Input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
            </div>
          ) : null}

          <p className="font-mono-meta text-[11px] leading-relaxed text-[var(--ink-tertiary)]">
            When signed in and saving to a project, requirements, brief versions, and client replies
            persist in PostgreSQL under per-owner access policies. Anonymous analysis never stores
            data.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Continue anonymously
            </Button>
            <Button type="submit" disabled={submitting}>
              {mode === 'signin' ? (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              ) : mode === 'signup' ? (
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Working...'
                  : mode === 'signin'
                    ? 'Sign in'
                    : mode === 'signup'
                      ? 'Create account'
                      : 'Send reset email'}
              </span>
            </Button>
          </div>
        </form>

        <div className="mt-4 flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3 font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
          <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Passwords are managed exclusively by Supabase Auth (never stored in app DB).</span>
        </div>
      </div>
    </div>
  );
}
