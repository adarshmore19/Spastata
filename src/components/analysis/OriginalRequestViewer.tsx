import { useEffect, useMemo, useRef } from 'react';
import { buildHighlightedSegments } from '@/lib/quoteUtils';
import type { Requirement, SourceSpan } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface FocusedEvidenceQuote {
  quote: string;
  span?: SourceSpan;
  label: string;
}

interface OriginalRequestViewerProps {
  originalText: string;
  requirements: readonly Requirement[];
  activeRequirementId: string | null;
  focusedQuote?: FocusedEvidenceQuote | null;
  onSelectRequirement: (requirementId: string) => void;
}

export function OriginalRequestViewer({
  originalText,
  requirements,
  activeRequirementId,
  focusedQuote,
  onSelectRequirement,
}: OriginalRequestViewerProps) {
  const activeSpanRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (activeRequirementId || focusedQuote) {
      activeSpanRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeRequirementId, focusedQuote]);

  const effectiveRequirements = useMemo(() => {
    if (!focusedQuote) return requirements;
    const focusReq: Requirement = {
      id: '__focused_quote__',
      category: 'conflict',
      classification: 'Unclear',
      label: focusedQuote.label,
      sourceQuote: focusedQuote.quote,
      explanation: focusedQuote.label,
      verificationStatus: 'verified',
      sourceSpan: focusedQuote.span,
    };
    return [...requirements, focusReq];
  }, [focusedQuote, requirements]);

  const segments = useMemo(
    () => buildHighlightedSegments(originalText, effectiveRequirements),
    [effectiveRequirements, originalText],
  );

  const reqLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const req of effectiveRequirements) {
      map.set(req.id, req.label);
    }
    return map;
  }, [effectiveRequirements]);

  const activeRequirement = useMemo(() => {
    if (focusedQuote) {
      return {
        label: focusedQuote.label,
        sourceQuote: focusedQuote.quote,
        classification: 'Conflict' as const,
      };
    }
    return requirements.find((req) => req.id === activeRequirementId) ?? null;
  }, [activeRequirementId, focusedQuote, requirements]);

  return (
    <aside
      aria-label="Original client request with highlighted source quotes"
      className="paper-sheet rounded-[4px] p-6 lg:sticky lg:top-24"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
            Source Text
          </p>
          <h2 className="font-display mt-0.5 text-xl font-medium tracking-tight text-[var(--ink-primary)]">
            Original client request
          </h2>
        </div>

        <div className="flex items-center gap-4 font-mono-meta text-[11px] uppercase">
          <span className="inline-flex items-center gap-1.5 text-[var(--status-confirmed-fg)]">
            <span
              className="inline-block h-2 w-2 bg-[var(--status-confirmed-mark)]"
              aria-hidden="true"
            />
            <span>Confirmed</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--status-unclear-fg)]">
            <span
              className="inline-block h-2 w-2 bg-[var(--status-unclear-mark)]"
              aria-hidden="true"
            />
            <span>Unclear</span>
          </span>
        </div>
      </div>

      {activeRequirement && activeRequirement.sourceQuote ? (
        <div className="mt-4 flex items-center justify-between gap-3 border-l-2 border-[var(--accent-primary)] bg-[var(--accent-tint)] px-3.5 py-2.5 text-xs">
          <span className="truncate font-medium text-[var(--accent-tint-foreground)]">
            Focused:{' '}
            {'id' in activeRequirement && activeRequirement.id ? `${activeRequirement.id} · ` : ''}
            {activeRequirement.label}
          </span>
          <span className="font-mono-meta shrink-0 text-[11px] text-[var(--accent-tint-foreground)] uppercase">
            {activeRequirement.classification}
          </span>
        </div>
      ) : null}

      <div
        data-testid="original-request-text"
        className="mt-4 border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 p-5 text-[17px] leading-[1.75] whitespace-pre-wrap text-[var(--ink-primary)]"
      >
        {segments.map((segment) => {
          if (!segment.classification || segment.requirementIds.length === 0) {
            return <span key={`${segment.start}-${segment.end}`}>{segment.text}</span>;
          }

          const isActive =
            (focusedQuote !== null &&
              focusedQuote !== undefined &&
              segment.requirementIds.includes('__focused_quote__')) ||
            (activeRequirementId !== null && segment.requirementIds.includes(activeRequirementId));
          const primaryId =
            segment.requirementIds.find((id) => id !== '__focused_quote__') ??
            segment.requirementIds[0]!;
          const labels = segment.requirementIds
            .map((id) => reqLabelMap.get(id))
            .filter(Boolean)
            .join('; ');

          return (
            <button
              key={`${segment.start}-${segment.end}`}
              ref={isActive ? activeSpanRef : undefined}
              type="button"
              onClick={() => onSelectRequirement(primaryId)}
              title={labels || undefined}
              aria-pressed={isActive}
              className={cn(
                'inline cursor-pointer rounded-[2px] px-0.5 text-left font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none',
                segment.classification === 'Confirmed'
                  ? 'border-b-2 border-[var(--status-confirmed-mark)] bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)] hover:brightness-95'
                  : 'border-b-2 border-dotted border-[var(--status-unclear-mark)] bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)] hover:brightness-95',
                isActive &&
                  'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-canvas)]',
              )}
            >
              {segment.text}
            </button>
          );
        })}
      </div>

      <p className="mt-3 font-mono-meta text-xs text-[var(--ink-tertiary)]">
        Wording preserved verbatim. Select any underlined phrase to inspect its item.
      </p>
    </aside>
  );
}
