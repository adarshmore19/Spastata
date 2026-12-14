import { useState } from 'react';
import { BookOpen, X } from 'lucide-react';

export function OnboardingBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <aside
      aria-label="Spastata workflow guide"
      className="no-print paper-sheet rounded-[4px] border border-[var(--border-hairline)] p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <BookOpen
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-mono-meta text-[11px] font-medium text-[var(--ink-primary)] uppercase">
              Evidence-backed workflow overview
            </p>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              <strong>Anonymous Mode:</strong> paste requests or upload ephemeral PDFs/DOCX/emails
              immediately with zero persistence. <strong>Sign in</strong> anytime for persistent
              projects, immutable scope baselines, drift/impact analysis, Specification Studio
              exports (PDF/DOCX/MD), and Jira/Linear/GitHub/Slack sync.
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Dismiss workflow guide"
          onClick={() => setDismissed(true)}
          className="cursor-pointer rounded-[2px] p-1 text-[var(--ink-tertiary)] hover:text-[var(--ink-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
