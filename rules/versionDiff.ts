import type {
  ApprovalStatus,
  BriefVersion,
  BriefVersionDiff,
  QuestionPriority,
  Requirement,
  RequirementModificationDiff,
} from '../src/lib/types';

function effectivePriority(req: Requirement): QuestionPriority {
  return req.priority ?? 'medium';
}

function effectiveApproval(req: Requirement): ApprovalStatus {
  return req.approvalStatus ?? (req.classification === 'Confirmed' ? 'Approved' : 'Pending');
}

/**
 * Compares two immutable brief versions structurally using stable P0 REQ-XXX identifiers,
 * missing decision IDs, and contradiction findings. Never relies solely on rendered text.
 */
export function compareBriefVersions(
  fromVersion: BriefVersion,
  toVersion: BriefVersion,
): BriefVersionDiff {
  const fromMap = new Map(fromVersion.requirementSnapshot.map((r) => [r.id, r]));
  const toMap = new Map(toVersion.requirementSnapshot.map((r) => [r.id, r]));

  const addedRequirements: Requirement[] = [];
  const removedRequirements: Requirement[] = [];
  const modifiedRequirements: RequirementModificationDiff[] = [];
  const changedPriorities: BriefVersionDiff['changedPriorities'] = [];
  const changedApprovalStates: BriefVersionDiff['changedApprovalStates'] = [];

  for (const after of toVersion.requirementSnapshot) {
    const before = fromMap.get(after.id);
    if (!before) {
      addedRequirements.push(after);
      continue;
    }

    const changedFields: RequirementModificationDiff['changedFields'] = [];
    if (before.label !== after.label) changedFields.push('label');
    if (before.classification !== after.classification) changedFields.push('classification');
    if ((before.sourceQuote ?? null) !== (after.sourceQuote ?? null)) {
      changedFields.push('sourceQuote');
    }

    const prevPriority = effectivePriority(before);
    const nextPriority = effectivePriority(after);
    if (prevPriority !== nextPriority) {
      changedFields.push('priority');
      changedPriorities.push({
        requirementId: after.id,
        label: after.label,
        from: prevPriority,
        to: nextPriority,
      });
    }

    const prevApproval = effectiveApproval(before);
    const nextApproval = effectiveApproval(after);
    if (prevApproval !== nextApproval) {
      changedFields.push('approvalStatus');
      changedApprovalStates.push({
        requirementId: after.id,
        label: after.label,
        from: prevApproval,
        to: nextApproval,
      });
    }

    if (changedFields.length > 0) {
      modifiedRequirements.push({
        requirementId: after.id,
        before,
        after,
        changedFields,
      });
    }
  }

  for (const before of fromVersion.requirementSnapshot) {
    if (!toMap.has(before.id)) {
      removedRequirements.push(before);
    }
  }

  const fromMissingIds = new Set(fromVersion.missingSnapshot.map((m) => m.id));
  const toMissingIds = new Set(toVersion.missingSnapshot.map((m) => m.id));

  const newUnresolvedDecisions = toVersion.missingSnapshot.filter((m) => !fromMissingIds.has(m.id));
  const resolvedDecisions = fromVersion.missingSnapshot.filter((m) => !toMissingIds.has(m.id));

  const fromConflictMap = new Map(fromVersion.conflictSnapshot.map((c) => [c.id, c]));
  const resolvedContradictions = toVersion.conflictSnapshot.filter((afterConflict) => {
    const prev = fromConflictMap.get(afterConflict.id);
    return (
      prev?.resolutionStatus === 'unresolved' && afterConflict.resolutionStatus !== 'unresolved'
    );
  });

  const newContradictions = toVersion.conflictSnapshot.filter(
    (afterConflict) => !fromConflictMap.has(afterConflict.id),
  );

  return {
    fromVersionNumber: fromVersion.versionNumber,
    toVersionNumber: toVersion.versionNumber,
    addedRequirements,
    removedRequirements,
    modifiedRequirements,
    changedPriorities,
    changedApprovalStates,
    newUnresolvedDecisions,
    resolvedDecisions,
    resolvedContradictions,
    newContradictions,
  };
}

export function formatDiffSummary(diff: BriefVersionDiff): string {
  const parts: string[] = [];
  if (diff.addedRequirements.length > 0) {
    parts.push(`+${diff.addedRequirements.length} added`);
  }
  if (diff.removedRequirements.length > 0) {
    parts.push(`-${diff.removedRequirements.length} removed`);
  }
  if (diff.modifiedRequirements.length > 0) {
    parts.push(`${diff.modifiedRequirements.length} modified`);
  }
  if (diff.resolvedDecisions.length > 0) {
    parts.push(`${diff.resolvedDecisions.length} missing resolved`);
  }
  if (diff.resolvedContradictions.length > 0) {
    parts.push(`${diff.resolvedContradictions.length} conflict(s) resolved`);
  }
  return parts.length > 0 ? parts.join(', ') : 'No structural changes';
}
