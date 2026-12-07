import { useState } from 'react';
import { Check, Highlighter, Pencil, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { MissingDecision, Requirement } from '@/lib/types';
import { cn } from '@/lib/utils';
import { VerificationIndicator } from './VerificationIndicator';

interface RequirementCardProps {
  item: Requirement | MissingDecision;
  isActive: boolean;
  onSelect: (id: string) => void;
  onUpdateRequirement?: (
    id: string,
    patch: { label?: string; suggestedClarification?: string },
  ) => void;
}

export function RequirementCard({
  item,
  isActive,
  onSelect,
  onUpdateRequirement,
}: RequirementCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState(item.label);
  const [draftClarification, setDraftClarification] = useState(
    'suggestedClarification' in item ? (item.suggestedClarification ?? '') : '',
  );

  const isMissing = item.classification === 'Missing';
  const isConfirmed = item.classification === 'Confirmed';
  const isUnclear = item.classification === 'Unclear';

  function startEditing(event: React.MouseEvent) {
    event.stopPropagation();
    setDraftLabel(item.label);
    setDraftClarification(
      'suggestedClarification' in item ? (item.suggestedClarification ?? '') : '',
    );
    setIsEditing(true);
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const trimmedLabel = draftLabel.trim();
    if (!trimmedLabel || !onUpdateRequirement) return;

    onUpdateRequirement(item.id, {
      label: trimmedLabel,
      suggestedClarification: isUnclear ? draftClarification.trim() || undefined : undefined,
    });
    setIsEditing(false);
  }

  return (
    <article
      id={`requirement-card-${item.id}`}
      className={cn(
        'border-l-[3px] px-4 py-4 transition-colors sm:px-5',
        isConfirmed && 'border-l-[var(--status-confirmed-mark)]',
        isUnclear && 'border-l-[var(--status-unclear-mark)]',
        isMissing && 'border-l-[var(--status-missing-mark)]',
        isActive
          ? 'bg-[var(--accent-tint)]/45 ring-1 ring-[var(--accent-primary)] ring-inset'
          : 'hover:bg-[var(--bg-canvas)]/70',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {isConfirmed ? (
            <Badge variant="confirmed">Confirmed</Badge>
          ) : isUnclear ? (
            <Badge variant="unclear">Unclear</Badge>
          ) : (
            <Badge variant="missing">Missing</Badge>
          )}

          <span className="font-mono-meta text-[11px] tracking-wider text-[var(--ink-tertiary)] uppercase">
            {item.category}
          </span>

          {!isMissing && 'verificationStatus' in item ? (
            <>
              <span className="text-[var(--border-strong)]" aria-hidden="true">
                /
              </span>
              <VerificationIndicator status={item.verificationStatus} />
            </>
          ) : null}
        </div>

        {!isMissing && !isEditing ? (
          <div className="flex items-center gap-1">
            {item.sourceQuote ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onSelect(item.id)}
                aria-label={`Highlight source quote for ${item.label}`}
                aria-pressed={isActive}
              >
                <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Locate</span>
              </Button>
            ) : null}
            {onUpdateRequirement ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={startEditing}
                aria-label={`Edit ${item.label}`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {isEditing ? (
        <form onSubmit={handleSave} onClick={(e) => e.stopPropagation()} className="mt-3 space-y-3">
          <div className="space-y-1.5">
            <label htmlFor={`edit-label-${item.id}`} className="text-xs font-medium">
              Requirement description
            </label>
            <Input
              id={`edit-label-${item.id}`}
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
            />
          </div>

          {isUnclear ? (
            <div className="space-y-1.5">
              <label htmlFor={`edit-clarification-${item.id}`} className="text-xs font-medium">
                Suggested clarification
              </label>
              <Textarea
                id={`edit-clarification-${item.id}`}
                value={draftClarification}
                onChange={(e) => setDraftClarification(e.target.value)}
                className="min-h-[76px]"
              />
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <Button type="submit" size="sm">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setIsEditing(false)}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3 space-y-2.5">
          <h3 className="text-base font-semibold leading-snug text-[var(--ink-primary)]">
            {item.label}
          </h3>

          {!isMissing && item.sourceQuote ? (
            <blockquote className="border-l-2 border-[var(--border-strong)] pl-3 font-display text-[15px] italic leading-relaxed text-[var(--ink-primary)]">
              &ldquo;{item.sourceQuote}&rdquo;
            </blockquote>
          ) : null}

          <p className="text-[15px] leading-relaxed text-[var(--ink-secondary)]">
            <span className="font-medium text-[var(--ink-primary)]">
              {isMissing ? 'Why it matters: ' : isUnclear ? 'Ambiguity: ' : 'Evidence note: '}
            </span>
            {item.explanation}
          </p>

          {isUnclear && 'suggestedClarification' in item && item.suggestedClarification ? (
            <p className="border-l-2 border-[var(--status-unclear-mark)] bg-[var(--status-unclear-bg)]/70 px-3.5 py-2 text-sm text-[var(--status-unclear-fg)]">
              <span className="font-semibold">Clarify with client: </span>
              {item.suggestedClarification}
            </p>
          ) : null}

          {isMissing ? (
            <p className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
              Status: To be confirmed
            </p>
          ) : null}
        </div>
      )}
    </article>
  );
}
