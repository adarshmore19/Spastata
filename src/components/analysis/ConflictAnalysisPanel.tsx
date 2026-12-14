import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Highlighter,
  History,
  ShieldAlert,
  Slash,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type {
  ConflictCategory,
  ConflictResolutionStatus,
  ConflictSeverity,
  ContradictionFinding,
  SourceSpan,
} from '@/lib/types';
import { cn } from '@/lib/utils';

interface ConflictAnalysisPanelProps {
  conflicts: readonly ContradictionFinding[];
  onResolveConflict: (id: string, status: ConflictResolutionStatus, note: string) => void;
  onLocateQuote?: (quote: string, span?: SourceSpan, label?: string) => void;
}

const CATEGORY_LABELS: Record<ConflictCategory, string> = {
  direct_contradiction: 'Direct contradiction',
  numeric_conflict: 'Numeric conflict',
  mutually_exclusive: 'Mutually exclusive',
  timeline_inconsistency: 'Timeline inconsistency',
  budget_scope_tension: 'Budget & scope tension',
  technical_conflict: 'Technical conflict',
  conditional_conflict: 'Conditional conflict',
};

const SEVERITY_LABEL: Record<ConflictSeverity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const STATUS_LABEL: Record<ConflictResolutionStatus, string> = {
  unresolved: 'Unresolved',
  resolved: 'Resolved',
  not_a_conflict: 'Not a conflict',
};

export function ConflictAnalysisPanel({
  conflicts,
  onResolveConflict,
  onLocateQuote,
}: ConflictAnalysisPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [targetStatus, setTargetStatus] = useState<ConflictResolutionStatus>('resolved');
  const [decisionNote, setDecisionNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  const unresolvedCount = conflicts.filter((c) => c.resolutionStatus === 'unresolved').length;

  function beginDecision(conflict: ContradictionFinding, status: ConflictResolutionStatus) {
    setEditingId(conflict.id);
    setTargetStatus(status);
    setDecisionNote(conflict.decisionNote ?? '');
    setNoteError(null);
  }

  function submitDecision(event: React.FormEvent, conflictId: string) {
    event.preventDefault();
    const trimmed = decisionNote.trim();
    if (!trimmed) {
      setNoteError('An explicit decision or explanation is required before updating status.');
      return;
    }
    onResolveConflict(conflictId, targetStatus, trimmed);
    setEditingId(null);
    setDecisionNote('');
    setNoteError(null);
  }

  return (
    <section
      aria-label="Conflict analysis"
      className="paper-sheet rounded-[4px] p-5 sm:p-6"
      data-testid="conflict-analysis-panel"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
            Consistency Check
          </p>
          <h2 className="font-display mt-0.5 text-xl font-medium tracking-tight text-[var(--ink-primary)]">
            Conflict analysis
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={unresolvedCount > 0 ? 'destructive' : 'confirmed'}>
            {unresolvedCount > 0 ? (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {conflicts.length === 0
                ? '0 conflicts'
                : `${unresolvedCount} unresolved of ${conflicts.length}`}
            </span>
          </Badge>
        </div>
      </div>

      {conflicts.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-secondary)]">
          No internal contradictions or scope-versus-budget tensions were detected in this request.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
          {conflicts.map((conflict) => {
            const isUnresolved = conflict.resolutionStatus === 'unresolved';
            const isEditing = editingId === conflict.id;
            const SeverityIcon =
              conflict.severity === 'critical'
                ? AlertOctagon
                : conflict.isPotentialRisk
                  ? ShieldAlert
                  : AlertTriangle;

            return (
              <li
                key={conflict.id}
                className={cn(
                  'space-y-3 border-l-[3px] px-4 py-4 sm:px-5',
                  isUnresolved
                    ? conflict.isPotentialRisk
                      ? 'border-l-[var(--status-unclear-mark)] bg-[var(--status-unclear-bg)]/25'
                      : 'border-l-[var(--status-danger-fg)] bg-[var(--status-danger-bg)]/30'
                    : 'border-l-[var(--status-confirmed-mark)] bg-[var(--bg-canvas)]/50',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-meta rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-primary)]">
                      {conflict.id}
                    </span>

                    <Badge
                      variant={
                        conflict.isPotentialRisk
                          ? 'unclear'
                          : conflict.severity === 'critical' || conflict.severity === 'high'
                            ? 'destructive'
                            : 'unclear'
                      }
                    >
                      <SeverityIcon className="h-3 w-3" aria-hidden="true" />
                      <span>{SEVERITY_LABEL[conflict.severity]}</span>
                    </Badge>

                    <Badge variant="outline">{CATEGORY_LABELS[conflict.category]}</Badge>

                    {conflict.isPotentialRisk ? (
                      <Badge variant="unclear">Potential risk</Badge>
                    ) : null}

                    <Badge variant="outline">
                      Origin: {conflict.origin === 'rules' ? 'Rules' : 'AI'}
                    </Badge>

                    <Badge
                      variant={
                        conflict.resolutionStatus === 'unresolved'
                          ? 'destructive'
                          : conflict.resolutionStatus === 'resolved'
                            ? 'confirmed'
                            : 'secondary'
                      }
                    >
                      {conflict.resolutionStatus === 'not_a_conflict' ? (
                        <Slash className="h-3 w-3" aria-hidden="true" />
                      ) : conflict.resolutionStatus === 'resolved' ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{STATUS_LABEL[conflict.resolutionStatus]}</span>
                    </Badge>
                  </div>

                  {!isEditing ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => beginDecision(conflict, 'resolved')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mark resolved</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => beginDecision(conflict, 'not_a_conflict')}
                      >
                        <Slash className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Not a conflict</span>
                      </Button>
                      {conflict.resolutionStatus !== 'unresolved' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => beginDecision(conflict, 'unresolved')}
                        >
                          Reopen
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                        Statement A
                      </p>
                      {onLocateQuote ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 px-1.5 text-xs"
                          onClick={() =>
                            onLocateQuote(
                              conflict.firstQuote,
                              conflict.firstSpan,
                              `${conflict.id} Statement A`,
                            )
                          }
                        >
                          <Highlighter className="h-3 w-3" aria-hidden="true" />
                          <span>Locate</span>
                        </Button>
                      ) : null}
                    </div>
                    <p className="mt-1 font-medium text-[var(--ink-primary)]">
                      {conflict.firstStatement}
                    </p>
                    <blockquote className="mt-1.5 border-l-2 border-[var(--border-strong)] pl-2.5 font-display text-sm italic text-[var(--ink-secondary)]">
                      &ldquo;{conflict.firstQuote}&rdquo;
                    </blockquote>
                  </div>

                  <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                        Statement B
                      </p>
                      {onLocateQuote ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 px-1.5 text-xs"
                          onClick={() =>
                            onLocateQuote(
                              conflict.secondQuote,
                              conflict.secondSpan,
                              `${conflict.id} Statement B`,
                            )
                          }
                        >
                          <Highlighter className="h-3 w-3" aria-hidden="true" />
                          <span>Locate</span>
                        </Button>
                      ) : null}
                    </div>
                    <p className="mt-1 font-medium text-[var(--ink-primary)]">
                      {conflict.secondStatement}
                    </p>
                    <blockquote className="mt-1.5 border-l-2 border-[var(--border-strong)] pl-2.5 font-display text-sm italic text-[var(--ink-secondary)]">
                      &ldquo;{conflict.secondQuote}&rdquo;
                    </blockquote>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                  <span className="font-medium text-[var(--ink-primary)]">
                    Why this conflicts:{' '}
                  </span>
                  {conflict.explanation}
                </p>

                <p className="border-l-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)]">
                  <span className="font-semibold">Suggested client question: </span>
                  {conflict.recommendedQuestion}
                </p>

                {isEditing ? (
                  <form
                    onSubmit={(e) => submitDecision(e, conflict.id)}
                    className="space-y-2.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5"
                  >
                    <label
                      htmlFor={`conflict-note-${conflict.id}`}
                      className="block font-mono-meta text-xs font-medium text-[var(--ink-primary)] uppercase"
                    >
                      Decision explanation ({STATUS_LABEL[targetStatus]})
                    </label>
                    <Textarea
                      id={`conflict-note-${conflict.id}`}
                      value={decisionNote}
                      onChange={(e) => {
                        setDecisionNote(e.target.value);
                        setNoteError(null);
                      }}
                      placeholder="Document which requirement stands or why these do not conflict..."
                      className="min-h-[72px]"
                    />
                    {noteError ? (
                      <p role="alert" className="text-xs text-[var(--status-danger-fg)]">
                        {noteError}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="submit" size="sm">
                        Save decision
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingId(null);
                          setNoteError(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : null}

                {conflict.decisionNote || conflict.decisionHistory.length > 0 ? (
                  <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs">
                    <p className="flex items-center gap-1.5 font-mono-meta text-[11px] font-medium text-[var(--ink-secondary)] uppercase">
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Decision log ({conflict.decisionHistory.length})</span>
                    </p>
                    <ul className="mt-1.5 space-y-1 text-[var(--ink-secondary)]">
                      {conflict.decisionHistory.map((entry, idx) => (
                        <li key={`${conflict.id}-hist-${idx}`}>
                          <span className="font-semibold text-[var(--ink-primary)]">
                            [{STATUS_LABEL[entry.status]}]
                          </span>{' '}
                          {entry.note}{' '}
                          <span className="font-mono-meta text-[10px] text-[var(--ink-tertiary)]">
                            — {entry.decidedBy}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
