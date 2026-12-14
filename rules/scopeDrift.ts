import type {
  DependencyImpactSnapshot,
  ScopeBaseline,
  ScopeChangeProposal,
  ScopeDriftBreakdown,
  ScopeDriftReport,
} from '../src/lib/types';

/**
 * Computes an explainable multi-axis ScopeDriftReport against an approved baseline.
 * Never collapses drift into a single naive percentage or equates minor edits with major new capabilities.
 */
export function buildScopeDriftReport(input: {
  projectId: string;
  baseline: ScopeBaseline;
  proposals: readonly ScopeChangeProposal[];
  dependencySnapshot?: DependencyImpactSnapshot | null;
}): ScopeDriftReport {
  const { projectId, baseline, proposals, dependencySnapshot } = input;
  const activeProposals = proposals.filter((p) => p.baselineId === baseline.id);

  const added = activeProposals.filter((p) => p.classification === 'added');
  const modified = activeProposals.filter((p) => p.classification === 'modified');
  const removed = activeProposals.filter((p) => p.classification === 'removed');
  const unchanged = activeProposals.filter((p) => p.classification === 'unchanged');
  const potentialConflicts = activeProposals.filter(
    (p) => p.classification === 'potential_conflict',
  );
  const uncertain = activeProposals.filter((p) => p.classification === 'uncertain');
  const unresolvedProposals = activeProposals.filter(
    (p) =>
      p.classification !== 'unchanged' &&
      (p.reviewStatus === 'pending' || p.reviewStatus === 'needs_clarification'),
  );

  const categoryMap = new Map<string, ScopeDriftBreakdown>();
  const ensureCat = (category: string): ScopeDriftBreakdown => {
    const existing = categoryMap.get(category);
    if (existing) return existing;
    const created: ScopeDriftBreakdown = {
      category,
      added: 0,
      modified: 0,
      removed: 0,
      potentialConflict: 0,
      uncertain: 0,
    };
    categoryMap.set(category, created);
    return created;
  };

  const severityBreakdown = {
    high: 0,
    medium: 0,
    low: 0,
    unknown: 0,
  };

  let priorityChanges = 0;
  let inclusionExclusionChanges = 0;

  for (const prop of activeProposals) {
    if (prop.classification === 'unchanged') continue;
    const cat = prop.proposedRequirement?.category ?? prop.originalRequirement?.category ?? 'scope';
    const entry = ensureCat(cat);
    if (prop.classification === 'added') entry.added += 1;
    if (prop.classification === 'modified') entry.modified += 1;
    if (prop.classification === 'removed') entry.removed += 1;
    if (prop.classification === 'potential_conflict') entry.potentialConflict += 1;
    if (prop.classification === 'uncertain') entry.uncertain += 1;

    const rating = prop.impact?.overallRating ?? 'unknown';
    severityBreakdown[rating] += 1;

    if (
      prop.originalRequirement?.priority &&
      prop.proposedRequirement?.priority &&
      prop.originalRequirement.priority !== prop.proposedRequirement.priority
    ) {
      priorityChanges += 1;
    }

    if (
      prop.classification === 'potential_conflict' &&
      prop.conflictFinding?.firstStatement.startsWith('Baseline explicit exclusion:')
    ) {
      inclusionExclusionChanges += 1;
    }
  }

  const newDependencies =
    dependencySnapshot?.edges.filter((edge) => edge.inferred || edge.status === 'new').length ?? 0;

  const majorScopeDifferences: string[] = [];
  for (const prop of potentialConflicts) {
    majorScopeDifferences.push(`Conflict: ${prop.explanation}`);
  }
  for (const prop of added.filter((p) => p.impact?.overallRating === 'high')) {
    majorScopeDifferences.push(
      `High-impact addition: ${prop.proposedRequirement?.label ?? prop.evidenceQuote ?? prop.explanation}`,
    );
  }
  for (const prop of modified.filter((p) => p.impact?.overallRating === 'high')) {
    majorScopeDifferences.push(
      `High-impact modification (${prop.originalRequirement?.id ?? ''}): ${prop.explanation}`,
    );
  }
  for (const prop of removed) {
    majorScopeDifferences.push(
      `Explicit removal request (${prop.originalRequirement?.id ?? ''}): ${prop.originalRequirement?.label ?? prop.explanation}`,
    );
  }

  const approvedCount = baseline.approvedRequirements.length;
  const proposedActiveCount =
    approvedCount +
    added.filter((p) => p.reviewStatus !== 'rejected').length -
    removed.filter((p) => p.reviewStatus === 'approved').length;

  return {
    projectId,
    baselineId: baseline.id,
    baselineName: baseline.name,
    originalSummary: `${approvedCount} approved requirement(s), ${baseline.scopeInclusions.length} explicit inclusion(s), ${baseline.scopeExclusions.length} exclusion(s), and ${baseline.unresolvedDecisions.length} unresolved decision(s) (Source v${baseline.sourceVersionNumber}).`,
    proposedSummary: `${proposedActiveCount} prospective requirement(s) with ${added.length} proposed addition(s), ${modified.length} modification(s), ${removed.length} removal request(s), and ${potentialConflicts.length} potential conflict(s).`,
    counts: {
      approvedBaselineCount: approvedCount,
      added: added.length,
      modified: modified.length,
      removed: removed.length,
      unchanged: unchanged.length,
      potentialConflict: potentialConflicts.length,
      uncertain: uncertain.length,
      unresolvedProposals: unresolvedProposals.length,
      newDependencies,
      priorityChanges,
      inclusionExclusionChanges,
    },
    categoryBreakdown: [...categoryMap.values()],
    severityBreakdown,
    addedRequirements: added,
    modifiedRequirements: modified,
    removedRequirements: removed,
    unresolvedChanges: unresolvedProposals,
    potentialConflicts,
    majorScopeDifferences,
    methodologyNote:
      'Scope drift is reported across distinct change classifications, impact ratings, and dependency edges rather than a single percentage so minor copy edits are never weighted equally with major architectural additions.',
  };
}
