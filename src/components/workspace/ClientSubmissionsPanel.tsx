import { useState } from 'react';
import { AlertTriangle, Check, MessageSquare, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ClientSubmission } from '@/lib/types';
import { cn } from '@/lib/utils';

interface ClientSubmissionsPanelProps {
  submissions: readonly ClientSubmission[];
  onReviewSubmission: (input: {
    submissionId: string;
    versionDescription?: string;
    decisions: ReadonlyArray<{
      proposalId: string;
      decision: 'approved' | 'rejected';
      note?: string;
    }>;
  }) => Promise<void>;
}

export function ClientSubmissionsPanel({
  submissions,
  onReviewSubmission,
}: ClientSubmissionsPanelProps) {
  const [selectedDecisions, setSelectedDecisions] = useState<
    Record<string, Record<string, 'approved' | 'rejected'>>
  >({});
  const [versionNotes, setVersionNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  function setChoice(submissionId: string, proposalId: string, decision: 'approved' | 'rejected') {
    setSelectedDecisions((prev) => ({
      ...prev,
      [submissionId]: {
        ...(prev[submissionId] ?? {}),
        [proposalId]: decision,
      },
    }));
  }

  async function handleApplySelected(submission: ClientSubmission) {
    const choices = selectedDecisions[submission.id] ?? {};
    const decisions = Object.entries(choices).map(([proposalId, decision]) => ({
      proposalId,
      decision,
    }));
    if (decisions.length === 0) return;

    setBusyId(submission.id);
    try {
      await onReviewSubmission({
        submissionId: submission.id,
        versionDescription: versionNotes[submission.id]?.trim() || undefined,
        decisions,
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="Client submissions" className="paper-sheet space-y-5 rounded-[4px] p-6">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
          Owner Gate
        </p>
        <h2 className="font-display mt-0.5 text-xl font-medium text-[var(--ink-primary)]">
          Client responses &amp; proposed changes
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Client portal submissions remain pending proposals until you approve or reject individual
          changes. Applying approved items creates a new immutable brief version.
        </p>
      </div>

      {submissions.length === 0 ? (
        <div className="rounded-[2px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--ink-secondary)]">
          No client portal submissions received yet. Share a client link to collect answers and
          requirement approvals.
        </div>
      ) : (
        <ul className="space-y-6">
          {submissions.map((sub) => {
            const subChoices = selectedDecisions[sub.id] ?? {};
            const hasPending = sub.proposals.some((p) => p.reviewStatus === 'pending');
            const selectedCount = Object.keys(subChoices).length;

            return (
              <li
                key={sub.id}
                className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/50 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <MessageSquare
                      className="h-4 w-4 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {sub.responderName}
                    </span>
                    <Badge
                      variant={
                        sub.status === 'completed'
                          ? 'confirmed'
                          : sub.status === 'partially_reviewed'
                            ? 'unclear'
                            : 'outline'
                      }
                    >
                      {sub.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                    {new Date(sub.createdAt).toLocaleString()}
                  </span>
                </div>

                {sub.answers.filter((a) => a.answer.trim()).length > 0 ? (
                  <div className="mt-3 space-y-2 text-xs">
                    <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                      Question answers
                    </p>
                    {sub.answers
                      .filter((a) => a.answer.trim())
                      .map((ans) => (
                        <div
                          key={ans.questionId}
                          className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5"
                        >
                          <p className="font-medium text-[var(--ink-secondary)]">
                            {ans.questionText}
                          </p>
                          <p className="mt-1 text-[var(--ink-primary)]">
                            &ldquo;{ans.answer}&rdquo;
                          </p>
                        </div>
                      ))}
                  </div>
                ) : null}

                {sub.additionalNotes ? (
                  <p className="mt-3 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--ink-primary)]">
                    <span className="font-semibold">Additional notes: </span>
                    {sub.additionalNotes}
                  </p>
                ) : null}

                <div className="mt-4 space-y-2.5">
                  <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                    Generated proposals ({sub.proposals.length})
                  </p>

                  {sub.proposals.length === 0 ? (
                    <p className="text-xs text-[var(--ink-secondary)]">
                      No structured requirement updates detected in this submission.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                      {sub.proposals.map((prop) => {
                        const chosen = subChoices[prop.id];
                        const isPending = prop.reviewStatus === 'pending';

                        return (
                          <li key={prop.id} className="space-y-2 p-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                {prop.kind === 'contradiction' ? (
                                  <Badge variant="destructive">
                                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                    <span>Contradiction</span>
                                  </Badge>
                                ) : (
                                  <Badge variant="outline">{prop.kind.replace('_', ' ')}</Badge>
                                )}
                                <Badge
                                  variant={
                                    prop.reviewStatus === 'approved'
                                      ? 'confirmed'
                                      : prop.reviewStatus === 'rejected'
                                        ? 'destructive'
                                        : 'unclear'
                                  }
                                >
                                  {prop.reviewStatus}
                                </Badge>
                              </div>

                              {isPending ? (
                                <div className="flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={chosen === 'approved' ? 'default' : 'outline'}
                                    onClick={() => setChoice(sub.id, prop.id, 'approved')}
                                    aria-label={`Select approve for ${prop.summary}`}
                                  >
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                    <span>Approve</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={chosen === 'rejected' ? 'destructive' : 'outline'}
                                    onClick={() => setChoice(sub.id, prop.id, 'rejected')}
                                    aria-label={`Select reject for ${prop.summary}`}
                                  >
                                    <X className="h-3 w-3" aria-hidden="true" />
                                    <span>Reject</span>
                                  </Button>
                                </div>
                              ) : null}
                            </div>

                            <p className="font-semibold text-[var(--ink-primary)]">
                              {prop.summary}
                            </p>
                            {prop.contradictionNote ? (
                              <p className="text-[var(--status-danger-fg)]">
                                {prop.contradictionNote}
                              </p>
                            ) : null}
                            {prop.resolvesMissingIds.length > 0 ? (
                              <p className="font-mono-meta text-[11px] text-[var(--status-confirmed-fg)]">
                                Resolves missing decision(s): {prop.resolvesMissingIds.join(', ')}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {hasPending ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
                    <Input
                      aria-label={`Brief version note for submission ${sub.id}`}
                      placeholder="Optional brief version note (e.g. Merged client clarifications)"
                      value={versionNotes[sub.id] ?? ''}
                      onChange={(e) =>
                        setVersionNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))
                      }
                      className={cn('h-9 flex-1 text-xs')}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={selectedCount === 0 || busyId === sub.id}
                      onClick={() => void handleApplySelected(sub)}
                    >
                      {busyId === sub.id
                        ? 'Applying...'
                        : `Apply ${selectedCount} reviewed decision(s)`}
                    </Button>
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
