import { AlertTriangle, Check, CheckCircle2, MessageSquarePlus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { ReplyMergeProposal, SessionBriefVersion } from '@/lib/types';
import { cn } from '@/lib/utils';
import { SessionBriefHistoryPanel } from './SessionBriefHistoryPanel';

interface ClientReplyMergeProps {
  replyText: string;
  proposals: readonly ReplyMergeProposal[];
  activeReplyRound?: number;
  sessionVersions?: readonly SessionBriefVersion[];
  onReplyTextChange: (value: string) => void;
  onAnalyzeReply: () => void;
  onApprove: (proposalId: string) => void;
  onApproveAll?: () => void;
  onReject: (proposalId: string) => void;
  onClearSessionHistory?: () => void;
}

export function ClientReplyMerge({
  replyText,
  proposals,
  activeReplyRound = 1,
  sessionVersions = [],
  onReplyTextChange,
  onAnalyzeReply,
  onApprove,
  onApproveAll,
  onReject,
  onClearSessionHistory,
}: ClientReplyMergeProps) {
  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    onAnalyzeReply();
  }

  const pendingCount = proposals.filter((p) => p.status === 'pending').length;

  return (
    <section aria-label="Client reply merge" className="mx-auto max-w-4xl space-y-6">
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
              Merge client reply
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Paste a follow-up message or a formatted SPASTATA CLIENT REPLY answer sheet. Proposed
              requirements and contradictions stay pending until you explicitly approve them.
            </p>
          </div>
          <Badge variant="outline">Reply round {activeReplyRound}</Badge>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="client-reply-input"
              className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-secondary)] uppercase"
            >
              Client reply message
            </label>
            <Textarea
              id="client-reply-input"
              value={replyText}
              onChange={(e) => onReplyTextChange(e.target.value)}
              placeholder='Paste the client reply — e.g. "We need 8 pages, and we&#39;ll provide the content." or paste SPASTATA CLIENT REPLY text.'
              className="min-h-[110px]"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={!replyText.trim()}>
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              <span>Review reply updates</span>
            </Button>
          </div>
        </form>
      </div>

      {proposals.length > 0 ? (
        <div className="paper-sheet rounded-[4px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-5 py-3.5">
            <h3 className="font-mono-meta text-xs font-semibold tracking-wider text-[var(--ink-primary)] uppercase">
              Proposed updates ({proposals.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                User approval required
              </span>
              {pendingCount > 1 && onApproveAll ? (
                <Button type="button" size="sm" onClick={onApproveAll}>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Approve all ({pendingCount})</span>
                </Button>
              ) : null}
            </div>
          </div>

          <ul className="divide-y divide-[var(--border-hairline)]">
            {proposals.map((proposal) => {
              const isContradiction = proposal.kind === 'contradiction';
              const isPending = proposal.status === 'pending';

              return (
                <li
                  key={proposal.id}
                  className={cn(
                    'space-y-3 border-l-[3px] px-5 py-4',
                    isContradiction
                      ? 'border-l-[var(--status-danger-fg)] bg-[var(--status-danger-bg)]/35'
                      : 'border-l-[var(--status-confirmed-mark)]',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {isContradiction ? (
                        <Badge variant="destructive">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          <span>Contradiction</span>
                        </Badge>
                      ) : (
                        <Badge variant="confirmed">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>Proposed {proposal.proposedRequirement.classification}</span>
                        </Badge>
                      )}

                      {proposal.sourceQuestionId ? (
                        <Badge variant="outline">{proposal.sourceQuestionId}</Badge>
                      ) : null}

                      <Badge variant="outline">{proposal.status}</Badge>
                    </div>

                    {isPending ? (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onApprove(proposal.id)}
                          aria-label={
                            isContradiction
                              ? `Approve update for ${proposal.proposedRequirement.label}`
                              : `Approve ${proposal.proposedRequirement.label}`
                          }
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isContradiction ? 'Approve update' : 'Approve'}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onReject(proposal.id)}
                          aria-label={
                            isContradiction
                              ? `Keep original instead of ${proposal.proposedRequirement.label}`
                              : `Reject ${proposal.proposedRequirement.label}`
                          }
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isContradiction ? 'Keep original' : 'Reject'}</span>
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  <p className="text-sm font-semibold text-[var(--ink-primary)]">
                    {proposal.proposedRequirement.label}
                  </p>

                  {isContradiction && proposal.existingRequirement ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs">
                        <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                          Original evidence
                        </p>
                        <p className="mt-1 font-medium text-[var(--ink-primary)]">
                          &ldquo;{proposal.existingRequirement.sourceQuote}&rdquo;
                        </p>
                      </div>
                      <div className="rounded-[2px] border border-[var(--status-danger-border)] bg-[var(--bg-surface)] p-3 text-xs">
                        <p className="font-mono-meta text-[11px] text-[var(--status-danger-fg)] uppercase">
                          Proposed reply update
                        </p>
                        <p className="mt-1 font-medium text-[var(--ink-primary)]">
                          &ldquo;{proposal.proposedRequirement.sourceQuote}&rdquo;
                        </p>
                      </div>
                    </div>
                  ) : proposal.proposedRequirement.sourceQuote ? (
                    <blockquote className="border-l-2 border-[var(--border-strong)] pl-3 font-display text-[15px] italic text-[var(--ink-primary)]">
                      Reply quote: &ldquo;{proposal.proposedRequirement.sourceQuote}&rdquo;
                    </blockquote>
                  ) : null}

                  {proposal.contradictionNote ? (
                    <p className="text-xs text-[var(--status-danger-fg)]">
                      {proposal.contradictionNote}
                    </p>
                  ) : null}

                  {proposal.resolvesMissingIds.length > 0 ? (
                    <p className="font-mono-meta text-xs text-[var(--status-confirmed-fg)]">
                      Resolves missing decision(s): {proposal.resolvesMissingIds.join(', ')}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {onClearSessionHistory ? (
        <SessionBriefHistoryPanel
          versions={sessionVersions}
          onClearHistory={onClearSessionHistory}
        />
      ) : null}
    </section>
  );
}
