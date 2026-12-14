import { useMemo, useState } from 'react';
import { Clock, GitCompare, History, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { compareSessionBriefVersions } from '@/lib/sessionHistory';
import type { RequirementConfirmationState, SessionBriefVersion } from '@/lib/types';

interface SessionBriefHistoryPanelProps {
  versions: readonly SessionBriefVersion[];
  onClearHistory: () => void;
}

const CONFIRMATION_LABELS: Record<RequirementConfirmationState, string> = {
  initially_confirmed: 'Initially confirmed',
  confirmed_in_reply: 'Confirmed in reply round',
  modified_in_reply: 'Modified in reply round',
  still_unresolved: 'Still unresolved',
  rejected: 'Rejected',
};

export function SessionBriefHistoryPanel({
  versions,
  onClearHistory,
}: SessionBriefHistoryPanelProps) {
  const [fromVerNum, setFromVerNum] = useState<number>(() => versions[0]?.versionNumber ?? 1);
  const [toVerNum, setToVerNum] = useState<number>(
    () => versions[versions.length - 1]?.versionNumber ?? 1,
  );

  const validFrom = useMemo(
    () => versions.find((v) => v.versionNumber === fromVerNum) ?? versions[0] ?? null,
    [fromVerNum, versions],
  );
  const validTo = useMemo(
    () =>
      versions.find((v) => v.versionNumber === toVerNum) ?? versions[versions.length - 1] ?? null,
    [toVerNum, versions],
  );

  const diff = useMemo(() => {
    if (!validFrom || !validTo || validFrom.versionNumber === validTo.versionNumber) {
      return null;
    }
    return compareSessionBriefVersions(validFrom, validTo);
  }, [validFrom, validTo]);

  return (
    <section
      aria-label="In-session multi-round brief history"
      data-testid="session-brief-history-panel"
      className="paper-sheet space-y-5 rounded-[4px] p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
            Browser-Session Multi-Round History
          </p>
          <h3 className="font-display mt-0.5 text-xl font-medium text-[var(--ink-primary)]">
            Immutable Brief Versions ({versions.length})
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Stored strictly in browser <code className="font-mono-meta">sessionStorage</code> for
            this tab. Refreshing preserves versions; closing the tab or clicking Clear erases
            history. Zero anonymous brief data is sent to any server or database.
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={versions.length === 0}
          onClick={onClearHistory}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear session history</span>
        </Button>
      </div>

      {versions.length === 0 ? (
        <p className="rounded-[2px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-4 text-sm text-[var(--ink-secondary)]">
          Session history was cleared. Run a new analysis or approve a reply update to start a new
          in-session version chain.
        </p>
      ) : (
        <>
          <ol className="space-y-3" aria-label="Brief versions timeline">
            {versions.map((ver) => {
              const confirmedCount = ver.requirementSnapshot.filter(
                (r) => r.classification === 'Confirmed',
              ).length;
              return (
                <li
                  key={ver.versionId}
                  className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="confirmed">
                        <History className="h-3 w-3" aria-hidden="true" />
                        <span>Version {ver.versionNumber}</span>
                      </Badge>
                      <Badge variant="outline">
                        {ver.sourceReplyRound === 0
                          ? 'Initial brief'
                          : `Reply round ${ver.sourceReplyRound}`}
                      </Badge>
                      <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                        <Clock className="mr-1 inline h-3 w-3" aria-hidden="true" />
                        {ver.timestamp.slice(0, 19).replace('T', ' ')}Z
                      </span>
                    </div>

                    <span className="font-mono-meta text-xs text-[var(--ink-secondary)]">
                      {confirmedCount} confirmed · {ver.missingSnapshot.length} missing
                    </span>
                  </div>

                  <p className="mt-2 text-sm font-medium text-[var(--ink-primary)]">
                    {ver.changeSummary}
                  </p>

                  {ver.approvedChanges.length > 0 ? (
                    <ul className="mt-2.5 space-y-1 border-t border-[var(--border-hairline)] pt-2 text-xs text-[var(--ink-secondary)]">
                      {ver.approvedChanges.map((change) => (
                        <li key={change.proposalId} className="flex flex-wrap items-center gap-1.5">
                          <ShieldCheck
                            className="h-3.5 w-3.5 shrink-0 text-[var(--status-confirmed-fg)]"
                            aria-hidden="true"
                          />
                          <span className="font-mono-meta font-semibold text-[var(--ink-primary)]">
                            {change.requirementId}
                          </span>
                          <span>({change.kind})</span>
                          {change.sourceQuestionId ? (
                            <Badge variant="outline">{change.sourceQuestionId}</Badge>
                          ) : null}
                          {change.sourceQuote ? (
                            <span className="italic">&ldquo;{change.sourceQuote}&rdquo;</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <details className="mt-2.5 text-xs">
                    <summary className="cursor-pointer font-mono-meta text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">
                      Inspect requirement confirmation metadata ({ver.requirementSnapshot.length})
                    </summary>
                    <ul className="mt-2 space-y-1 border-l-2 border-[var(--border-hairline)] pl-3">
                      {ver.requirementSnapshot.map((req) => (
                        <li key={req.id} className="text-[var(--ink-secondary)]">
                          <span className="font-mono-meta font-semibold text-[var(--ink-primary)]">
                            {req.id}
                          </span>{' '}
                          · {req.label} —{' '}
                          <span className="font-medium">
                            {req.confirmationState
                              ? CONFIRMATION_LABELS[req.confirmationState]
                              : req.classification}
                          </span>
                          {req.confirmedInRound !== undefined
                            ? ` (Round ${req.confirmedInRound})`
                            : ''}
                          {req.confirmedAt ? ` at ${req.confirmedAt.slice(0, 19)}Z` : ''}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ol>

          {versions.length >= 2 ? (
            <div className="space-y-4 border-t border-[var(--border-hairline)] pt-5">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--ink-primary)]">
                  <GitCompare className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Compare any two versions</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label htmlFor="session-compare-from" className="font-mono-meta uppercase">
                    From
                  </label>
                  <select
                    id="session-compare-from"
                    value={validFrom?.versionNumber ?? 1}
                    onChange={(e) => setFromVerNum(Number(e.target.value))}
                    className="h-8 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--ink-primary)]"
                  >
                    {versions.map((v) => (
                      <option key={v.versionId} value={v.versionNumber}>
                        Version {v.versionNumber} (
                        {v.sourceReplyRound === 0 ? 'Initial' : `Round ${v.sourceReplyRound}`})
                      </option>
                    ))}
                  </select>

                  <label htmlFor="session-compare-to" className="font-mono-meta uppercase">
                    To
                  </label>
                  <select
                    id="session-compare-to"
                    value={validTo?.versionNumber ?? 1}
                    onChange={(e) => setToVerNum(Number(e.target.value))}
                    className="h-8 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--ink-primary)]"
                  >
                    {versions.map((v) => (
                      <option key={v.versionId} value={v.versionNumber}>
                        Version {v.versionNumber} (
                        {v.sourceReplyRound === 0 ? 'Initial' : `Round ${v.sourceReplyRound}`})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {diff ? (
                <div
                  data-testid="session-version-diff"
                  className="grid grid-cols-1 gap-4 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 p-4 text-xs md:grid-cols-2"
                >
                  <div>
                    <h4 className="font-mono-meta font-semibold text-[var(--ink-primary)] uppercase">
                      Added requirements ({diff.addedRequirements.length})
                    </h4>
                    {diff.addedRequirements.length === 0 ? (
                      <p className="mt-1 text-[var(--ink-tertiary)]">None</p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {diff.addedRequirements.map((r) => (
                          <li key={r.id}>
                            <span className="font-mono-meta font-semibold">{r.id}</span>: {r.label}
                            {r.sourceQuote ? ` ("${r.sourceQuote}")` : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h4 className="font-mono-meta font-semibold text-[var(--ink-primary)] uppercase">
                      Modified &amp; Approval Changes ({diff.modifiedRequirements.length})
                    </h4>
                    {diff.modifiedRequirements.length === 0 ? (
                      <p className="mt-1 text-[var(--ink-tertiary)]">None</p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {diff.modifiedRequirements.map((m) => (
                          <li key={m.requirementId}>
                            <span className="font-mono-meta font-semibold">{m.requirementId}</span>:{' '}
                            {m.after.label} ({m.changedFields.join(', ')})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h4 className="font-mono-meta font-semibold text-[var(--ink-primary)] uppercase">
                      Removed requirements ({diff.removedRequirements.length})
                    </h4>
                    {diff.removedRequirements.length === 0 ? (
                      <p className="mt-1 text-[var(--ink-tertiary)]">None</p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {diff.removedRequirements.map((r) => (
                          <li key={r.id}>
                            <span className="font-mono-meta font-semibold">{r.id}</span>: {r.label}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h4 className="font-mono-meta font-semibold text-[var(--ink-primary)] uppercase">
                      Decisions Resolved ({diff.resolvedDecisions.length}) &amp; Still Unresolved
                    </h4>
                    {diff.resolvedDecisions.length === 0 ? (
                      <p className="mt-1 text-[var(--ink-tertiary)]">
                        No open decisions settled between v{diff.fromVersionNumber} and v
                        {diff.toVersionNumber}. Remaining missing:{' '}
                        {validTo?.missingSnapshot.length ?? 0}.
                      </p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {diff.resolvedDecisions.map((d) => (
                          <li key={d.id}>Resolved: {d.label}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-secondary)]">
                  Select two different versions above to inspect requirement and decision changes.
                </p>
              )}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
