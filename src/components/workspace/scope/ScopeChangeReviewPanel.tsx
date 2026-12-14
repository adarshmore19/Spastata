import { useState } from 'react';
import { AlertTriangle, Check, HelpCircle, Search, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type {
  ClientSubmission,
  ScopeBaseline,
  ScopeChangeClassification,
  ScopeChangeProposal,
  ScopeChangeSourceType,
} from '@/lib/types';
import { cn } from '@/lib/utils';

interface ScopeChangeReviewPanelProps {
  activeBaseline: ScopeBaseline | null;
  proposals: readonly ScopeChangeProposal[];
  submissions: readonly ClientSubmission[];
  onAnalyzeChange: (input: {
    incomingText: string;
    sourceType: ScopeChangeSourceType;
    sourceLabel?: string;
  }) => Promise<void>;
  onReviewProposals: (input: {
    decisions: Array<{
      proposalId: string;
      decision: 'approved' | 'rejected' | 'needs_clarification';
      note?: string;
    }>;
    versionDescription?: string;
  }) => Promise<void>;
}

type QueueFilter = 'all' | 'pending' | ScopeChangeClassification | 'needs_clarification';

const CLASSIFICATION_LABELS: Record<ScopeChangeClassification, string> = {
  added: 'Added requirement',
  modified: 'Modified requirement',
  removed: 'Removed requirement',
  unchanged: 'Unchanged',
  potential_conflict: 'Potential conflict',
  uncertain: 'Uncertain change',
};

export function ScopeChangeReviewPanel({
  activeBaseline,
  proposals,
  submissions,
  onAnalyzeChange,
  onReviewProposals,
}: ScopeChangeReviewPanelProps) {
  const [sourceType, setSourceType] = useState<ScopeChangeSourceType>('client_message');
  const [incomingText, setIncomingText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const [filter, setFilter] = useState<QueueFilter>('pending');
  const [notesByProposal, setNotesByProposal] = useState<Record<string, string>>({});
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [versionDesc, setVersionDesc] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const visibleProposals = proposals.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'pending')
      return p.reviewStatus === 'pending' && p.classification !== 'unchanged';
    if (filter === 'needs_clarification') return p.reviewStatus === 'needs_clarification';
    return p.classification === filter;
  });

  const safeBulkCandidates = proposals.filter(
    (p) =>
      p.reviewStatus === 'pending' &&
      (p.classification === 'added' ||
        p.classification === 'modified' ||
        p.classification === 'removed'),
  );

  async function handleAnalyze(event: React.FormEvent) {
    event.preventDefault();
    if (!incomingText.trim() || !activeBaseline) return;
    setAnalyzing(true);
    try {
      await onAnalyzeChange({
        incomingText: incomingText.trim(),
        sourceType,
      });
      setIncomingText('');
      setFilter('pending');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSingleDecision(
    proposalId: string,
    decision: 'approved' | 'rejected' | 'needs_clarification',
  ) {
    setReviewing(true);
    try {
      await onReviewProposals({
        decisions: [
          { proposalId, decision, note: notesByProposal[proposalId]?.trim() || undefined },
        ],
        versionDescription: versionDesc.trim() || undefined,
      });
    } finally {
      setReviewing(false);
    }
  }

  async function handleBulkApprove() {
    if (safeBulkCandidates.length === 0) return;
    setReviewing(true);
    try {
      await onReviewProposals({
        decisions: safeBulkCandidates.map((p) => ({
          proposalId: p.id,
          decision: 'approved',
          note: notesByProposal[p.id]?.trim() || 'Bulk-approved non-conflicting proposal',
        })),
        versionDescription:
          versionDesc.trim() || `Bulk approved ${safeBulkCandidates.length} scope proposal(s)`,
      });
      setConfirmBulkOpen(false);
      setVersionDesc('');
    } finally {
      setReviewing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Incoming Change Analyzer */}
      <div className="paper-sheet rounded-[4px] p-6">
        <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
          Compare incoming request against approved baseline
        </h3>
        {!activeBaseline ? (
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Approve a Scope Baseline first in the <strong>Baseline Overview</strong> tab before
            running scope change detection.
          </p>
        ) : (
          <form onSubmit={(e) => void handleAnalyze(e)} className="mt-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="scope-source-type" className="text-xs font-medium">
                  Change source
                </label>
                <select
                  id="scope-source-type"
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as ScopeChangeSourceType)}
                  className="h-8 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                >
                  <option value="client_message">New client message</option>
                  <option value="client_portal">Client portal submission</option>
                  <option value="owner_addition">Owner-added requirement</option>
                  <option value="brief_update">Updated project brief</option>
                  <option value="requirement_proposal">Requirement proposal</option>
                </select>
              </div>

              {submissions.length > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    Import portal reply:
                  </span>
                  <select
                    aria-label="Import portal reply text"
                    defaultValue=""
                    onChange={(e) => {
                      const sub = submissions.find((s) => s.id === e.target.value);
                      if (!sub) return;
                      const compiled = [
                        ...sub.answers.filter((a) => a.answer.trim()).map((a) => a.answer),
                        sub.additionalNotes,
                      ]
                        .filter(Boolean)
                        .join('\n');
                      if (compiled) {
                        setIncomingText(compiled);
                        setSourceType('client_portal');
                      }
                    }}
                    className="h-8 max-w-[200px] rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                  >
                    <option value="">Choose submission...</option>
                    {submissions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.responderName} ({new Date(s.createdAt).toLocaleDateString()})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            <div className="space-y-1">
              <label htmlFor="scope-incoming-text" className="text-xs font-medium">
                Incoming request or change text
              </label>
              <textarea
                id="scope-incoming-text"
                rows={4}
                value={incomingText}
                onChange={(e) => setIncomingText(e.target.value)}
                placeholder="Paste new client message or requested scope change (e.g. 'Add payment integration, an admin dashboard, and remove email notifications.')"
                className="w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              />
            </div>

            <div className="flex items-center justify-end">
              <Button type="submit" disabled={analyzing || !incomingText.trim()}>
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{analyzing ? 'Analyzing drift...' : 'Analyze against baseline'}</span>
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Review Queue */}
      <div className="paper-sheet space-y-4 rounded-[4px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
              Scope review queue ({proposals.filter((p) => p.classification !== 'unchanged').length}
              )
            </h3>
            <p className="text-xs text-[var(--ink-secondary)]">
              Approve, reject, or request clarification. Approved changes create an immutable brief
              version without altering historical baselines.
            </p>
          </div>

          {safeBulkCandidates.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              {confirmBulkOpen ? (
                <>
                  <Input
                    value={versionDesc}
                    onChange={(e) => setVersionDesc(e.target.value)}
                    placeholder="Optional version note..."
                    className="h-8 w-52 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={reviewing}
                    onClick={() => void handleBulkApprove()}
                  >
                    Confirm approve ({safeBulkCandidates.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmBulkOpen(false)}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmBulkOpen(true)}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bulk approve non-conflicting ({safeBulkCandidates.length})</span>
                </Button>
              )}
            </div>
          ) : null}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter scope proposals">
          {(
            [
              { id: 'pending', label: 'Pending' },
              { id: 'added', label: 'Added' },
              { id: 'modified', label: 'Modified' },
              { id: 'removed', label: 'Removed' },
              { id: 'potential_conflict', label: 'Conflicts' },
              { id: 'needs_clarification', label: 'Needs clarification' },
              { id: 'all', label: 'All proposals' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                'cursor-pointer rounded-[2px] border px-2.5 py-1 font-mono-meta text-[11px] transition-colors',
                filter === f.id
                  ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {visibleProposals.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--ink-tertiary)]">
            No scope change proposals match this filter.
          </p>
        ) : (
          <ul className="space-y-4">
            {visibleProposals.map((prop) => (
              <li
                key={prop.id}
                className="space-y-3 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        prop.classification === 'potential_conflict' ||
                        prop.classification === 'removed'
                          ? 'destructive'
                          : prop.classification === 'uncertain'
                            ? 'unclear'
                            : prop.classification === 'added' || prop.classification === 'modified'
                              ? 'confirmed'
                              : 'outline'
                      }
                    >
                      {prop.classification === 'potential_conflict' ? (
                        <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                      ) : prop.classification === 'uncertain' ? (
                        <HelpCircle className="mr-1 h-3 w-3" aria-hidden="true" />
                      ) : null}
                      {CLASSIFICATION_LABELS[prop.classification]}
                    </Badge>

                    <Badge variant="outline">Status: {prop.reviewStatus}</Badge>
                    <Badge variant="outline">Confidence: {prop.confidence}</Badge>
                    {prop.impact ? (
                      <Badge
                        variant={
                          prop.impact.overallRating === 'high'
                            ? 'destructive'
                            : prop.impact.overallRating === 'medium'
                              ? 'unclear'
                              : 'outline'
                        }
                      >
                        Impact: {prop.impact.overallRating.toUpperCase()}
                      </Badge>
                    ) : null}
                  </div>

                  <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    {prop.relatedRequirementIds.join(', ') || prop.proposedRequirement?.id || 'NEW'}
                  </span>
                </div>

                <p className="text-sm font-medium text-[var(--ink-primary)]">
                  {prop.proposedRequirement?.label ??
                    prop.originalRequirement?.label ??
                    prop.explanation}
                </p>

                <p className="text-xs text-[var(--ink-secondary)]">{prop.explanation}</p>

                {prop.originalRequirement && prop.classification !== 'added' ? (
                  <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
                    <span className="font-mono-meta text-[10px] text-[var(--ink-tertiary)] uppercase">
                      Original baseline ({prop.originalRequirement.id}):
                    </span>{' '}
                    {prop.originalRequirement.label}
                  </div>
                ) : null}

                {prop.evidenceQuote ? (
                  <blockquote className="border-l-2 border-[var(--accent-primary)] pl-3 text-xs italic text-[var(--ink-primary)]">
                    &ldquo;{prop.evidenceQuote}&rdquo;
                  </blockquote>
                ) : null}

                {prop.reviewNote ? (
                  <p className="font-mono-meta text-xs text-[var(--ink-secondary)]">
                    Decision note: {prop.reviewNote}
                  </p>
                ) : null}

                {prop.classification !== 'unchanged' &&
                prop.reviewStatus !== 'approved' &&
                prop.reviewStatus !== 'rejected' ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                    <Input
                      aria-label={`Review rationale for ${prop.id}`}
                      value={notesByProposal[prop.id] ?? ''}
                      onChange={(e) =>
                        setNotesByProposal((prev) => ({ ...prev, [prop.id]: e.target.value }))
                      }
                      placeholder={
                        prop.classification === 'potential_conflict'
                          ? 'Conflict resolution rationale required to approve...'
                          : 'Optional review / rejection note...'
                      }
                      className="h-8 min-w-[200px] flex-1 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={reviewing}
                      onClick={() => void handleSingleDecision(prop.id, 'approved')}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Approve</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={reviewing}
                      onClick={() => void handleSingleDecision(prop.id, 'needs_clarification')}
                    >
                      <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clarify</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={reviewing}
                      onClick={() => void handleSingleDecision(prop.id, 'rejected')}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
