function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}
import type { BriefVersion, Requirement, ScopeBaseline, ScopeBoundaryItem } from '../src/lib/types';

export interface CreateBaselineDraftInput {
  id?: string;
  projectId: string;
  sourceVersion: BriefVersion;
  name: string;
  createdBy: string;
  createdByName: string;
  scopeInclusions?: string[];
  scopeExclusions?: string[];
  status?: 'draft' | 'pending_approval';
}

function toBoundaryItems(texts: readonly string[] | undefined): ScopeBoundaryItem[] {
  if (!texts || texts.length === 0) return [];
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const items: ScopeBoundaryItem[] = [];
  for (const raw of texts) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: `bnd-${randomUUID()}`,
      text: trimmed,
      origin: 'user',
      createdAt: now,
    });
  }
  return items;
}

/**
 * Only explicitly approved Confirmed requirements qualify for baseline approved scope.
 * Unclear requirements remain flagged unresolved; Missing decisions are never converted.
 */
export function partitionRequirementsForBaseline(requirements: readonly Requirement[]): {
  approvedRequirements: Requirement[];
  unclearRequirements: Requirement[];
  excludedPendingCount: number;
} {
  const approvedRequirements: Requirement[] = [];
  const unclearRequirements: Requirement[] = [];
  let excludedPendingCount = 0;

  for (const req of requirements) {
    if (req.approvalStatus === 'Rejected') {
      continue;
    }
    if (req.classification === 'Confirmed') {
      const effectiveApproved = req.approvalStatus
        ? req.approvalStatus === 'Approved'
        : req.origin !== 'AI';
      if (effectiveApproved) {
        approvedRequirements.push({ ...req, approvalStatus: 'Approved' });
      } else {
        excludedPendingCount += 1;
      }
      continue;
    }
    if (req.classification === 'Unclear') {
      unclearRequirements.push({ ...req, approvalStatus: 'Pending' });
    }
  }

  return { approvedRequirements, unclearRequirements, excludedPendingCount };
}

export function buildScopeBaselineDraft(input: CreateBaselineDraftInput): ScopeBaseline {
  const { approvedRequirements, unclearRequirements } = partitionRequirementsForBaseline(
    input.sourceVersion.requirementSnapshot,
  );

  return {
    id: input.id ?? `base-${randomUUID()}`,
    projectId: input.projectId,
    sourceVersionId: input.sourceVersion.id,
    sourceVersionNumber: input.sourceVersion.versionNumber,
    name: input.name.trim(),
    status: input.status ?? 'pending_approval',
    createdBy: input.createdBy,
    createdByName: input.createdByName,
    approvedRequirements,
    unclearRequirements,
    unresolvedDecisions: [...input.sourceVersion.missingSnapshot],
    scopeInclusions: toBoundaryItems(input.scopeInclusions),
    scopeExclusions: toBoundaryItems(input.scopeExclusions),
    createdAt: new Date().toISOString(),
  };
}

export function validateBaselineForApproval(
  baseline: ScopeBaseline,
  sourceVersion?: BriefVersion,
): { ok: true } | { ok: false; reason: string } {
  if (baseline.status === 'approved') {
    return { ok: false, reason: 'Baseline is already approved and immutable.' };
  }
  if (baseline.status === 'rejected' || baseline.status === 'superseded') {
    return { ok: false, reason: `Baseline cannot be approved from ${baseline.status} state.` };
  }

  if (baseline.approvedRequirements.length === 0 && baseline.scopeInclusions.length === 0) {
    return {
      ok: false,
      reason:
        'At least one approved Confirmed requirement or explicit scope inclusion is required before approving a baseline.',
    };
  }

  if (sourceVersion) {
    const blockingConflict = sourceVersion.conflictSnapshot.find(
      (c) =>
        c.resolutionStatus === 'unresolved' && (c.severity === 'critical' || c.severity === 'high'),
    );
    if (blockingConflict) {
      return {
        ok: false,
        reason: `Resolve unresolved ${blockingConflict.severity} contradiction (${blockingConflict.id}) before approving this baseline.`,
      };
    }
  }

  return { ok: true };
}
