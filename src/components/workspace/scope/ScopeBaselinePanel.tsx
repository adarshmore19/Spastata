import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { BriefVersion, ScopeBaseline } from '@/lib/types';

interface ScopeBaselinePanelProps {
  versions: readonly BriefVersion[];
  baselines: readonly ScopeBaseline[];
  activeBaseline: ScopeBaseline | null;
  onCreateBaseline: (input: {
    sourceVersionId: string;
    name: string;
    scopeInclusions: string[];
    scopeExclusions: string[];
    approveImmediately: boolean;
    confirmedApproval: boolean;
  }) => Promise<void>;
  onReviewBaseline: (input: {
    baselineId: string;
    decision: 'approve' | 'reject';
    note?: string;
    confirmedApproval?: boolean;
  }) => Promise<void>;
}

export function ScopeBaselinePanel({
  versions,
  baselines,
  activeBaseline,
  onCreateBaseline,
  onReviewBaseline,
}: ScopeBaselinePanelProps) {
  const defaultVersionId =
    versions.find((v) => v.approvalStatus === 'approved')?.id ?? versions[0]?.id ?? '';
  const [sourceVersionId, setSourceVersionId] = useState(defaultVersionId);
  const [name, setName] = useState('');
  const [inclusionInput, setInclusionInput] = useState('');
  const [exclusionInput, setExclusionInput] = useState('');
  const [inclusions, setInclusions] = useState<string[]>([]);
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [confirmImmediateApproval, setConfirmImmediateApproval] = useState(false);
  const [pendingApproveId, setPendingApproveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedVersionId = versions.some((v) => v.id === sourceVersionId)
    ? sourceVersionId
    : defaultVersionId;

  function addBoundary(kind: 'inclusion' | 'exclusion') {
    const raw = (kind === 'inclusion' ? inclusionInput : exclusionInput).trim();
    if (!raw) return;
    if (kind === 'inclusion') {
      setInclusions((prev) => (prev.includes(raw) ? prev : [...prev, raw]));
      setInclusionInput('');
    } else {
      setExclusions((prev) => (prev.includes(raw) ? prev : [...prev, raw]));
      setExclusionInput('');
    }
  }

  async function handleSubmitCreate(approveImmediately: boolean) {
    if (!selectedVersionId || !name.trim()) return;
    setBusy(true);
    try {
      await onCreateBaseline({
        sourceVersionId: selectedVersionId,
        name: name.trim(),
        scopeInclusions: inclusions,
        scopeExclusions: exclusions,
        approveImmediately,
        confirmedApproval: approveImmediately,
      });
      setName('');
      setInclusions([]);
      setExclusions([]);
      setConfirmImmediateApproval(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleBaselineDecision(
    baselineId: string,
    decision: 'approve' | 'reject',
    confirmedApproval?: boolean,
  ) {
    setBusy(true);
    try {
      await onReviewBaseline({ baselineId, decision, confirmedApproval });
      setPendingApproveId(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {activeBaseline ? (
        <div className="paper-sheet rounded-[4px] border border-[var(--status-confirmed-border)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="confirmed">
                  <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                  Approved Scope Baseline
                </Badge>
                <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                  Source Brief v{activeBaseline.sourceVersionNumber}
                </span>
                {activeBaseline.approvedAt ? (
                  <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                    Approved {new Date(activeBaseline.approvedAt).toLocaleDateString()}
                  </span>
                ) : null}
              </div>
              <h3 className="font-display mt-1.5 text-xl font-medium text-[var(--ink-primary)]">
                {activeBaseline.name}
              </h3>
            </div>
            <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
              Immutable reference snapshot
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                Included Approved Scope ({activeBaseline.approvedRequirements.length})
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--ink-primary)]">
                {activeBaseline.approvedRequirements.map((req) => (
                  <li key={req.id} className="flex items-start gap-1.5">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-confirmed-fg)]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-mono-meta">{req.id}</strong>: {req.label}
                    </span>
                  </li>
                ))}
                {activeBaseline.scopeInclusions.map((inc) => (
                  <li key={inc.id} className="flex items-start gap-1.5">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-confirmed-fg)]"
                      aria-hidden="true"
                    />
                    <span>
                      <Badge variant="outline" className="mr-1 text-[10px]">
                        User-defined inclusion
                      </Badge>
                      {inc.text}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                Explicit Scope Exclusions ({activeBaseline.scopeExclusions.length})
              </p>
              {activeBaseline.scopeExclusions.length === 0 ? (
                <p className="mt-2 text-xs text-[var(--ink-tertiary)]">
                  No user-defined exclusions recorded on this baseline.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-[var(--ink-primary)]">
                  {activeBaseline.scopeExclusions.map((exc) => (
                    <li key={exc.id} className="flex items-start gap-1.5">
                      <XCircle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-danger-fg)]"
                        aria-hidden="true"
                      />
                      <span>
                        <Badge variant="outline" className="mr-1 text-[10px]">
                          User-defined
                        </Badge>
                        {exc.text}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
              <p className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase">
                Unresolved Items (
                {activeBaseline.unclearRequirements.length +
                  activeBaseline.unresolvedDecisions.length}
                )
              </p>
              <p className="mt-1 text-[11px] text-[var(--ink-tertiary)]">
                Unclear items & missing decisions stay excluded from approved baseline commitments.
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[var(--ink-secondary)]">
                {activeBaseline.unclearRequirements.map((u) => (
                  <li key={u.id} className="flex items-start gap-1.5">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-unclear-fg)]"
                      aria-hidden="true"
                    />
                    <span>
                      [Unclear] {u.id}: {u.label}
                    </span>
                  </li>
                ))}
                {activeBaseline.unresolvedDecisions.map((m) => (
                  <li key={m.id} className="flex items-start gap-1.5">
                    <ShieldAlert
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-unclear-fg)]"
                      aria-hidden="true"
                    />
                    <span>[Missing] {m.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div className="paper-sheet rounded-[4px] border border-dashed border-[var(--border-strong)] p-6">
          <p className="font-display text-lg text-[var(--ink-primary)]">
            No approved scope baseline active yet
          </p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Approve a scope baseline from a saved brief version below to detect incoming scope
            drift, impacts, and dependency breaks.
          </p>
        </div>
      )}

      {/* Create Baseline Form */}
      <div className="paper-sheet rounded-[4px] p-6">
        <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
          Create scope baseline from brief version
        </h3>
        {versions.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Create a brief snapshot in the <strong>Versions</strong> tab first before establishing a
            scope baseline.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="baseline-name-input" className="text-xs font-medium">
                  Baseline name
                </label>
                <Input
                  id="baseline-name-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Phase 1 Signed Scope Baseline"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="baseline-version-select" className="text-xs font-medium">
                  Source brief version
                </label>
                <select
                  id="baseline-version-select"
                  value={selectedVersionId}
                  onChange={(e) => setSourceVersionId(e.target.value)}
                  className="h-9 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.versionNumber} — {v.description} ({v.approvalStatus})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="baseline-inclusion-input" className="text-xs font-medium">
                  User-defined scope inclusions (optional)
                </label>
                <div className="flex gap-2">
                  <Input
                    id="baseline-inclusion-input"
                    value={inclusionInput}
                    onChange={(e) => setInclusionInput(e.target.value)}
                    placeholder="e.g. Desktop & mobile viewport support"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => addBoundary('inclusion')}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add</span>
                  </Button>
                </div>
                {inclusions.length > 0 ? (
                  <ul className="space-y-1 text-xs">
                    {inclusions.map((item, idx) => (
                      <li key={idx} className="flex items-center justify-between gap-2">
                        <span>+ {item}</span>
                        <button
                          type="button"
                          onClick={() => setInclusions((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[var(--ink-tertiary)] hover:text-[var(--ink-primary)]"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div className="space-y-2">
                <label htmlFor="baseline-exclusion-input" className="text-xs font-medium">
                  User-defined scope exclusions (optional)
                </label>
                <div className="flex gap-2">
                  <Input
                    id="baseline-exclusion-input"
                    value={exclusionInput}
                    onChange={(e) => setExclusionInput(e.target.value)}
                    placeholder="e.g. Native mobile apps, multi-currency"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => addBoundary('exclusion')}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add</span>
                  </Button>
                </div>
                {exclusions.length > 0 ? (
                  <ul className="space-y-1 text-xs">
                    {exclusions.map((item, idx) => (
                      <li key={idx} className="flex items-center justify-between gap-2">
                        <span>- {item}</span>
                        <button
                          type="button"
                          onClick={() => setExclusions((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[var(--ink-tertiary)] hover:text-[var(--ink-primary)]"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>

            {confirmImmediateApproval ? (
              <div className="space-y-2 rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] p-3 text-xs text-[var(--status-unclear-fg)]">
                <p>
                  Confirm locking this immutable approved baseline
                  {activeBaseline ? ` (supersedes "${activeBaseline.name}")` : ''}. Unclear and
                  Missing items remain excluded.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !name.trim()}
                    onClick={() => void handleSubmitCreate(true)}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Confirm & approve baseline</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmImmediateApproval(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !name.trim()}
                  onClick={() => void handleSubmitCreate(false)}
                >
                  Save draft baseline
                </Button>
                <Button
                  type="button"
                  disabled={busy || !name.trim()}
                  onClick={() => setConfirmImmediateApproval(true)}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create & approve baseline</span>
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Baseline History */}
      {baselines.length > 0 ? (
        <div className="paper-sheet rounded-[4px] p-6">
          <h3 className="font-display text-lg font-medium text-[var(--ink-primary)]">
            Scope baseline ledger ({baselines.length})
          </h3>
          <ul className="mt-3 divide-y divide-[var(--border-hairline)]">
            {baselines.map((b) => (
              <li key={b.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[var(--ink-primary)]">{b.name}</span>
                    <Badge
                      variant={
                        b.status === 'approved'
                          ? 'confirmed'
                          : b.status === 'rejected'
                            ? 'destructive'
                            : 'outline'
                      }
                    >
                      {b.status}
                    </Badge>
                    <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                      v{b.sourceVersionNumber} • {b.approvedRequirements.length} approved req(s)
                    </span>
                  </div>

                  {b.status === 'draft' || b.status === 'pending_approval' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {pendingApproveId === b.id ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleBaselineDecision(b.id, 'approve', true)}
                          >
                            Confirm approval
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setPendingApproveId(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => setPendingApproveId(b.id)}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void handleBaselineDecision(b.id, 'reject')}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
