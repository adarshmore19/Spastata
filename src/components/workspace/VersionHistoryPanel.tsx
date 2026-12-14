import { useState } from 'react';
import { GitBranch, GitCompare, PlusCircle, ShieldCheck } from 'lucide-react';
import { compareBriefVersions } from '@rules/versionDiff';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { BriefVersion, BriefVersionDiff } from '@/lib/types';

interface VersionHistoryPanelProps {
  versions: readonly BriefVersion[];
  canCreateRevision: boolean;
  onCreateVersion: (description: string, approvalStatus: 'draft' | 'approved') => Promise<void>;
  onLoadSnapshotToWorkspace?: (version: BriefVersion) => void;
}

export function VersionHistoryPanel({
  versions,
  canCreateRevision,
  onCreateVersion,
  onLoadSnapshotToWorkspace,
}: VersionHistoryPanelProps) {
  const [description, setDescription] = useState('');
  const [approvalStatus, setApprovalStatus] = useState<'draft' | 'approved'>('draft');
  const [fromId, setFromId] = useState<string>(versions[1]?.id ?? versions[0]?.id ?? '');
  const [toId, setToId] = useState<string>(versions[0]?.id ?? '');
  const [saving, setSaving] = useState(false);

  const selectedFrom = versions.find((v) => v.id === (fromId || versions[1]?.id)) ?? versions[1];
  const selectedTo = versions.find((v) => v.id === (toId || versions[0]?.id)) ?? versions[0];

  const diff: BriefVersionDiff | null =
    selectedFrom && selectedTo && selectedFrom.id !== selectedTo.id
      ? compareBriefVersions(selectedFrom, selectedTo)
      : null;

  async function handleSaveVersion(event: React.FormEvent) {
    event.preventDefault();
    if (!description.trim()) return;
    setSaving(true);
    try {
      await onCreateVersion(description.trim(), approvalStatus);
      setDescription('');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Brief version history" className="space-y-6">
      {canCreateRevision ? (
        <div className="paper-sheet rounded-[4px] p-6">
          <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
            Create immutable brief version
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Snapshots freeze the current brief, canonical REQ-XXX requirements, missing decisions,
            and contradictions. Historical versions can never be overwritten.
          </p>

          <form
            onSubmit={(e) => void handleSaveVersion(e)}
            className="mt-4 flex flex-wrap items-end gap-3"
          >
            <div className="min-w-[240px] flex-1 space-y-1">
              <label htmlFor="version-desc-input" className="text-xs font-medium">
                Version description
              </label>
              <Input
                id="version-desc-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. v2: Client clarified authentication and 8 pages"
                required
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="version-status-select" className="text-xs font-medium">
                Approval status
              </label>
              <select
                id="version-status-select"
                value={approvalStatus}
                onChange={(e) => setApprovalStatus(e.target.value as 'draft' | 'approved')}
                className="h-9 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
              >
                <option value="draft">Draft revision</option>
                <option value="approved">Approved milestone</option>
              </select>
            </div>

            <Button type="submit" disabled={saving || !description.trim()}>
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save version snapshot'}</span>
            </Button>
          </form>
        </div>
      ) : null}

      {versions.length === 0 ? (
        <div className="paper-sheet rounded-[4px] border border-dashed border-[var(--border-strong)] p-10 text-center">
          <p className="font-display text-lg text-[var(--ink-primary)]">
            No saved brief versions yet
          </p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Save an initial snapshot from the active analysis to begin immutable version tracking.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="paper-sheet rounded-[4px] p-6 lg:col-span-6">
            <div className="border-b border-[var(--border-hairline)] pb-3">
              <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
                Version ledger ({versions.length})
              </h3>
            </div>
            <ul className="mt-4 divide-y divide-[var(--border-hairline)]">
              {versions.map((ver) => (
                <li key={ver.id} className="space-y-2 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">
                        <GitBranch className="h-3 w-3" aria-hidden="true" />
                        <span>v{ver.versionNumber}</span>
                      </Badge>
                      <Badge variant={ver.approvalStatus === 'approved' ? 'confirmed' : 'unclear'}>
                        {ver.approvalStatus === 'approved' ? (
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        ) : null}
                        <span>{ver.approvalStatus}</span>
                      </Badge>
                    </div>
                    {onLoadSnapshotToWorkspace ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => onLoadSnapshotToWorkspace(ver)}
                      >
                        Inspect / branch new revision
                      </Button>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium text-[var(--ink-primary)]">{ver.description}</p>
                  <p className="font-mono-meta text-xs text-[var(--ink-secondary)]">
                    {ver.changeSummary}
                  </p>
                  <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    By {ver.authorName} · {new Date(ver.createdAt).toLocaleString()} ·{' '}
                    {ver.requirementSnapshot.length} requirement(s)
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className="paper-sheet rounded-[4px] p-6 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
                  Compare versions (by REQ-ID)
                </h3>
              </div>
            </div>

            {versions.length < 2 ? (
              <p className="mt-4 text-sm text-[var(--ink-secondary)]">
                Create at least two versions to compare structured requirement changes.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="compare-from" className="text-xs font-medium">
                      Baseline (from)
                    </label>
                    <select
                      id="compare-from"
                      value={selectedFrom?.id ?? ''}
                      onChange={(e) => setFromId(e.target.value)}
                      className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.versionNumber} — {v.description}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="compare-to" className="text-xs font-medium">
                      Target (to)
                    </label>
                    <select
                      id="compare-to"
                      value={selectedTo?.id ?? ''}
                      onChange={(e) => setToId(e.target.value)}
                      className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.versionNumber} — {v.description}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {diff ? (
                  <div className="space-y-3 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 p-4 text-xs">
                    <p className="font-mono-meta font-semibold text-[var(--ink-primary)]">
                      Structured diff: v{diff.fromVersionNumber} → v{diff.toVersionNumber}
                    </p>

                    {diff.addedRequirements.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[var(--status-confirmed-fg)]">
                          Added requirements ({diff.addedRequirements.length})
                        </p>
                        <ul className="mt-1 space-y-1">
                          {diff.addedRequirements.map((r) => (
                            <li key={r.id}>
                              <code>{r.id}</code>: {r.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {diff.removedRequirements.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[var(--status-danger-fg)]">
                          Removed requirements ({diff.removedRequirements.length})
                        </p>
                        <ul className="mt-1 space-y-1">
                          {diff.removedRequirements.map((r) => (
                            <li key={r.id}>
                              <code>{r.id}</code>: {r.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {diff.modifiedRequirements.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[var(--status-unclear-fg)]">
                          Modified requirements ({diff.modifiedRequirements.length})
                        </p>
                        <ul className="mt-1 space-y-1">
                          {diff.modifiedRequirements.map((m) => (
                            <li key={m.requirementId}>
                              <code>{m.requirementId}</code> ({m.changedFields.join(', ')}): &ldquo;
                              {m.before.label}&rdquo; → &ldquo;{m.after.label}&rdquo;
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {diff.changedApprovalStates.length > 0 ? (
                      <div>
                        <p className="font-semibold text-[var(--ink-primary)]">
                          Approval status changes ({diff.changedApprovalStates.length})
                        </p>
                        <ul className="mt-1 space-y-1">
                          {diff.changedApprovalStates.map((a) => (
                            <li key={a.requirementId}>
                              <code>{a.requirementId}</code>: {a.from} → {a.to}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {diff.resolvedDecisions.length > 0 ? (
                      <p className="text-[var(--status-confirmed-fg)]">
                        Resolved missing decisions:{' '}
                        {diff.resolvedDecisions.map((d) => d.label).join(', ')}
                      </p>
                    ) : null}

                    {diff.resolvedContradictions.length > 0 ? (
                      <p className="text-[var(--status-confirmed-fg)]">
                        Resolved contradictions:{' '}
                        {diff.resolvedContradictions.map((c) => c.id).join(', ')}
                      </p>
                    ) : null}

                    {diff.addedRequirements.length === 0 &&
                    diff.removedRequirements.length === 0 &&
                    diff.modifiedRequirements.length === 0 &&
                    diff.resolvedDecisions.length === 0 &&
                    diff.resolvedContradictions.length === 0 ? (
                      <p className="text-[var(--ink-secondary)]">
                        No structural requirement changes between these two versions.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Select two distinct versions to inspect differences.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
