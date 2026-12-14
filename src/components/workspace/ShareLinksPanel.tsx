import { useState } from 'react';
import { Copy, Link2, ShieldOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ShareLink, SharePermissions } from '@/lib/types';

interface ShareLinksPanelProps {
  links: readonly ShareLink[];
  onCreateLink: (input: {
    label: string;
    expiresInDays: number;
    permissions: SharePermissions;
  }) => Promise<{ link: ShareLink; rawToken: string }>;
  onRevokeLink: (linkId: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

export function ShareLinksPanel({
  links,
  onCreateLink,
  onRevokeLink,
  onNotify,
}: ShareLinksPanelProps) {
  const [label, setLabel] = useState('Client scope review');
  const [expiresInDays, setExpiresInDays] = useState(14);
  const [answerQuestions, setAnswerQuestions] = useState(true);
  const [approveRequirements, setApproveRequirements] = useState(true);
  const [lastGeneratedUrl, setLastGeneratedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleGenerate(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const readOnly = !answerQuestions && !approveRequirements;
      const created = await onCreateLink({
        label: label.trim() || 'Client review link',
        expiresInDays,
        permissions: { readOnly, answerQuestions, approveRequirements },
      });
      const portalUrl = `${window.location.origin}/?portal=${encodeURIComponent(created.rawToken)}`;
      setLastGeneratedUrl(portalUrl);
      onNotify('Secure client share link created');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create share link', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyUrl(url: string) {
    await navigator.clipboard.writeText(url);
    onNotify('Portal URL copied to clipboard');
  }

  return (
    <section aria-label="Client share links" className="paper-sheet space-y-5 rounded-[4px] p-6">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
          Collaboration Security
        </p>
        <h2 className="font-display mt-0.5 text-xl font-medium text-[var(--ink-primary)]">
          Share links
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Generate unguessable tokens for clients (no client login required). Only SHA-256 token
          hashes are stored; copy newly generated URLs right away.
        </p>
      </div>

      <form onSubmit={(e) => void handleGenerate(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="share-link-label" className="text-xs font-medium">
              Link label
            </label>
            <Input
              id="share-link-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="share-link-expiry" className="text-xs font-medium">
              Expires after
            </label>
            <select
              id="share-link-expiry"
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Number(e.target.value))}
              className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              <option value={3}>3 days</option>
              <option value={7}>7 days</option>
              <option value={14}>14 days</option>
              <option value={30}>30 days</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={answerQuestions}
              onChange={(e) => setAnswerQuestions(e.target.checked)}
            />
            <span>Allow answering client questions</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={approveRequirements}
              onChange={(e) => setApproveRequirements(e.target.checked)}
            />
            <span>Allow approving / flagging requirements</span>
          </label>
        </div>

        <Button type="submit" disabled={busy}>
          <Link2 className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? 'Generating...' : 'Generate secure share link'}</span>
        </Button>
      </form>

      {lastGeneratedUrl ? (
        <div className="rounded-[2px] border border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] p-3.5 text-xs">
          <p className="font-semibold text-[var(--status-confirmed-fg)]">
            Share URL (shown once — copy now):
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="flex-1 truncate rounded-[2px] bg-[var(--bg-surface)] px-2 py-1.5 font-mono-meta text-[11px] text-[var(--ink-primary)]">
              {lastGeneratedUrl}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleCopyUrl(lastGeneratedUrl)}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy link</span>
            </Button>
          </div>
        </div>
      ) : null}

      {links.length === 0 ? (
        <div className="rounded-[2px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-6 text-center text-sm text-[var(--ink-secondary)]">
          No share links generated for this project yet.
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
          {links.map((link) => {
            const isExpired = new Date(link.expiresAt).getTime() <= Date.now();
            const isRevoked = Boolean(link.revokedAt);
            const statusText = isRevoked ? 'Revoked' : isExpired ? 'Expired' : 'Active';

            return (
              <li
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--ink-primary)]">{link.label}</span>
                    <Badge variant={isRevoked || isExpired ? 'destructive' : 'confirmed'}>
                      {statusText}
                    </Badge>
                    <Badge variant="outline">
                      {link.permissions.readOnly ? 'Read-only' : 'Interactive portal'}
                    </Badge>
                  </div>
                  <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    Expires {new Date(link.expiresAt).toLocaleString()} · Hash{' '}
                    {link.tokenHash.slice(0, 12)}…
                  </p>
                </div>

                {!isRevoked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void onRevokeLink(link.id)}
                  >
                    <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Revoke</span>
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
