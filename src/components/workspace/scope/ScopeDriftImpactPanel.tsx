import { useState } from 'react';
import { Activity, AlertCircle, HelpCircle, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ScopeChangeProposal, ScopeDriftReport } from '@/lib/types';

interface ScopeDriftImpactPanelProps {
  drift: ScopeDriftReport | null;
  proposals: readonly ScopeChangeProposal[];
}

export function ScopeDriftImpactPanel({ drift, proposals }: ScopeDriftImpactPanelProps) {
  const impactProposals = proposals.filter((p) => p.classification !== 'unchanged' && p.impact);
  const [selectedProposalId, setSelectedProposalId] = useState<string>(
    impactProposals[0]?.id ?? '',
  );

  const activeProposal =
    impactProposals.find((p) => p.id === selectedProposalId) ?? impactProposals[0] ?? null;

  if (!drift) {
    return (
      <div className="paper-sheet rounded-[4px] border border-dashed border-[var(--border-strong)] p-8 text-center">
        <p className="font-display text-lg text-[var(--ink-primary)]">
          No drift analysis available yet
        </p>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Approve a scope baseline and analyze incoming changes to view category drift and
          11-dimension impact breakdowns.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Scope Drift Summary */}
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="border-b border-[var(--border-hairline)] pb-3">
          <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
            Scope drift analysis ({drift.baselineName})
          </h3>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">{drift.methodologyNote}</p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
              Original approved baseline
            </p>
            <p className="mt-1 text-sm text-[var(--ink-primary)]">{drift.originalSummary}</p>
          </div>
          <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
              Current proposed scope
            </p>
            <p className="mt-1 text-sm text-[var(--ink-primary)]">{drift.proposedSummary}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {(
            [
              { label: 'Added', value: drift.counts.added },
              { label: 'Modified', value: drift.counts.modified },
              { label: 'Removed', value: drift.counts.removed },
              { label: 'Conflicts', value: drift.counts.potentialConflict },
              { label: 'Uncertain', value: drift.counts.uncertain },
              { label: 'Pending Review', value: drift.counts.unresolvedProposals },
              { label: 'New Deps', value: drift.counts.newDependencies },
            ] as const
          ).map((metric) => (
            <div
              key={metric.label}
              className="rounded-[2px] border border-[var(--border-hairline)] p-2.5"
            >
              <p className="font-mono-meta text-[10px] text-[var(--ink-tertiary)] uppercase">
                {metric.label}
              </p>
              <p className="font-display mt-1 text-xl font-medium text-[var(--ink-primary)]">
                {metric.value}
              </p>
            </div>
          ))}
        </div>

        {drift.majorScopeDifferences.length > 0 ? (
          <div className="mt-4 rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] p-3.5">
            <p className="font-mono-meta text-[11px] font-medium text-[var(--status-unclear-fg)] uppercase">
              Major scope differences
            </p>
            <ul className="mt-1.5 space-y-1 text-xs text-[var(--status-unclear-fg)]">
              {drift.majorScopeDifferences.map((diff, i) => (
                <li key={i}>• {diff}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* Multi-Dimensional Change Impact Inspector */}
      <div className="paper-sheet rounded-[4px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div>
            <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
              Change impact inspector
            </h3>
            <p className="text-xs text-[var(--ink-secondary)]">
              Distinguishes explicitly requested changes from derived engineering implications and
              unknown timeline/budget items.
            </p>
          </div>
          {impactProposals.length > 0 ? (
            <select
              aria-label="Select scope change proposal for impact breakdown"
              value={activeProposal?.id ?? ''}
              onChange={(e) => setSelectedProposalId(e.target.value)}
              className="h-9 max-w-xs rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
            >
              {impactProposals.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.classification.toUpperCase()}]{' '}
                  {p.proposedRequirement?.label ??
                    p.originalRequirement?.label ??
                    p.explanation.slice(0, 60)}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {!activeProposal?.impact ? (
          <p className="mt-4 text-sm text-[var(--ink-secondary)]">
            No pending or evaluated non-unchanged scope proposals yet.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  activeProposal.impact.overallRating === 'high'
                    ? 'destructive'
                    : activeProposal.impact.overallRating === 'medium'
                      ? 'unclear'
                      : 'outline'
                }
              >
                Overall impact: {activeProposal.impact.overallRating.toUpperCase()}
              </Badge>
              <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                Affected REQs:{' '}
                {activeProposal.impact.affectedRequirementIds.join(', ') || 'New capability'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {activeProposal.impact.dimensions.map((dim) => (
                <div
                  key={dim.dimension}
                  className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-meta text-xs font-medium text-[var(--ink-primary)] uppercase">
                      {dim.dimension.replace('_', ' ')}
                    </span>
                    <Badge
                      variant={
                        dim.rating === 'high'
                          ? 'destructive'
                          : dim.rating === 'medium'
                            ? 'unclear'
                            : dim.rating === 'unknown'
                              ? 'outline'
                              : 'confirmed'
                      }
                    >
                      {dim.rating === 'unknown' ? (
                        <HelpCircle className="mr-1 h-3 w-3" aria-hidden="true" />
                      ) : dim.rating === 'high' ? (
                        <AlertCircle className="mr-1 h-3 w-3" aria-hidden="true" />
                      ) : dim.rating === 'medium' ? (
                        <Activity className="mr-1 h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Info className="mr-1 h-3 w-3" aria-hidden="true" />
                      )}
                      {dim.rating.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {dim.explanation}
                  </p>
                  {dim.derivedImplications.length > 0 ? (
                    <p className="mt-1.5 text-[11px] text-[var(--ink-primary)]">
                      <strong>Implication:</strong> {dim.derivedImplications[0]}
                    </p>
                  ) : null}
                  {dim.unresolvedDecisions.length > 0 ? (
                    <p className="mt-1 text-[11px] text-[var(--status-unclear-fg)]">
                      <strong>Unresolved:</strong> {dim.unresolvedDecisions[0]}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
