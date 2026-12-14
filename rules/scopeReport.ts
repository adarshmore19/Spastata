import type {
  ApprovalAuditRecord,
  DependencyImpactSnapshot,
  Project,
  ScopeBaseline,
  ScopeChangeProposal,
  ScopeDriftReport,
  ScopeIntelligenceReport,
} from '../src/lib/types';

export function buildScopeIntelligenceReport(input: {
  project: Project;
  activeBaseline: ScopeBaseline | null;
  drift: ScopeDriftReport | null;
  proposals: readonly ScopeChangeProposal[];
  dependencySnapshot: DependencyImpactSnapshot | null;
  approvalHistory: readonly ApprovalAuditRecord[];
}): ScopeIntelligenceReport {
  const { project, activeBaseline, drift, proposals, dependencySnapshot, approvalHistory } = input;
  const recommendedActions: string[] = [];

  if (!activeBaseline) {
    recommendedActions.push(
      'Save an approved brief version and approve a Scope Baseline to track future scope changes.',
    );
  } else {
    const conflicts = proposals.filter(
      (p) => p.classification === 'potential_conflict' && p.reviewStatus === 'pending',
    );
    if (conflicts.length > 0) {
      recommendedActions.push(
        `Resolve ${conflicts.length} potential scope conflict(s) with the client before approving conflicting proposals.`,
      );
    }
    const clarifications = proposals.filter((p) => p.reviewStatus === 'needs_clarification');
    if (clarifications.length > 0) {
      recommendedActions.push(
        `Send clarification follow-ups for ${clarifications.length} uncertain scope item(s).`,
      );
    }
    const pending = proposals.filter((p) => p.reviewStatus === 'pending');
    if (pending.length > 0) {
      recommendedActions.push(
        `Review ${pending.length} pending scope change proposal(s) individually in the Review Queue.`,
      );
    }
    if (dependencySnapshot && dependencySnapshot.unresolvedDependencyIds.length > 0) {
      recommendedActions.push(
        `Address ${dependencySnapshot.unresolvedDependencyIds.length} unresolved dependency prerequisite(s) flagged in the dependency graph.`,
      );
    }
    if (activeBaseline.unresolvedDecisions.length > 0) {
      recommendedActions.push(
        `Confirm ${activeBaseline.unresolvedDecisions.length} missing baseline decision(s) before committing schedule or budget.`,
      );
    }
  }

  return {
    project,
    activeBaseline,
    drift,
    proposals: [...proposals],
    dependencySnapshot,
    approvalHistory: [...approvalHistory],
    recommendedActions:
      recommendedActions.length > 0
        ? recommendedActions
        : ['Scope baseline and change proposals are currently in sync with no pending actions.'],
    generatedAt: new Date().toISOString(),
  };
}

function formatProposalLine(p: ScopeChangeProposal): string {
  const label = p.proposedRequirement?.label ?? p.originalRequirement?.label ?? p.explanation;
  const reqIds = p.relatedRequirementIds.length > 0 ? p.relatedRequirementIds.join(', ') : 'NEW';
  const quote = p.evidenceQuote ? `Quote: \`"${p.evidenceQuote}"\`` : 'No quote';
  const impactNote = p.impact
    ? `Impact: **${p.impact.overallRating.toUpperCase()}**`
    : 'Impact: unassessed';
  return `- **[${reqIds}] (${p.reviewStatus.toUpperCase()})** ${label} — ${quote} | ${impactNote}`;
}

export function formatScopeReportAsMarkdown(report: ScopeIntelligenceReport): string {
  const {
    project,
    activeBaseline,
    drift,
    proposals,
    dependencySnapshot,
    approvalHistory,
    recommendedActions,
  } = report;

  const added = proposals.filter((p) => p.classification === 'added');
  const modified = proposals.filter((p) => p.classification === 'modified');
  const removed = proposals.filter((p) => p.classification === 'removed');
  const conflicts = proposals.filter((p) => p.classification === 'potential_conflict');

  const lines: string[] = [
    `# Spastata Scope Intelligence Report: ${project.name}`,
    '',
    '## 1. Project Information',
    `- **Project:** ${project.name} (${project.projectType})`,
    `- **Status:** ${project.status}`,
    `- **Client:** ${project.clientName ?? 'Not specified'}`,
    `- **Generated:** ${report.generatedAt}`,
    '',
    '## 2. Active Baseline Details',
    activeBaseline
      ? `- **Baseline:** ${activeBaseline.name} (${activeBaseline.status})\n- **Source Brief Version:** v${activeBaseline.sourceVersionNumber}\n- **Approved At:** ${activeBaseline.approvedAt ?? 'Pending explicit approval'}`
      : '- No active scope baseline approved yet.',
    '',
    '## 3. Original Approved Scope',
    activeBaseline && activeBaseline.approvedRequirements.length > 0
      ? activeBaseline.approvedRequirements
          .map(
            (r) =>
              `- **${r.id}**: ${r.label}${r.sourceQuote ? ` — Quote: \`"${r.sourceQuote}"\`` : ''}`,
          )
          .join('\n')
      : '- No approved requirements frozen yet.',
    '',
    '## 4. Current Proposed Scope Summary',
    drift ? drift.proposedSummary : '- Pending baseline creation.',
    '',
    '## 5. Added Requirements',
    added.length > 0 ? added.map(formatProposalLine).join('\n') : '- None',
    '',
    '## 6. Modified Requirements',
    modified.length > 0 ? modified.map(formatProposalLine).join('\n') : '- None',
    '',
    '## 7. Removed Requirements (Explicitly Requested)',
    removed.length > 0 ? removed.map(formatProposalLine).join('\n') : '- None',
    '',
    '## 8. Potential Conflicts',
    conflicts.length > 0
      ? conflicts
          .map(
            (c) =>
              `- **${c.conflictFinding?.id ?? c.id} (${c.conflictFinding?.severity ?? 'high'})**: ${c.explanation} — Incoming quote: \`"${c.evidenceQuote ?? ''}"\``,
          )
          .join('\n')
      : '- None',
    '',
    '## 9. Multi-Dimensional Impact Analysis',
    ...(drift
      ? [
          `- **Severity Counts:** High: ${drift.severityBreakdown.high}, Medium: ${drift.severityBreakdown.medium}, Low: ${drift.severityBreakdown.low}, Unknown: ${drift.severityBreakdown.unknown}`,
          `- **Methodology:** ${drift.methodologyNote}`,
        ]
      : ['- Impact breakdown unavailable until changes are analyzed against a baseline.']),
    ...proposals
      .filter((p) => p.impact)
      .slice(0, 10)
      .map(
        (p) =>
          `- **${p.proposedRequirement?.label ?? p.originalRequirement?.label ?? p.id}** — Overall: \`${p.impact!.overallRating.toUpperCase()}\` | Derived technical implications: ${p.impact!.derivedTechnicalImplications.join('; ') || 'None'} | Unresolved: ${p.impact!.unresolvedDecisions.join('; ') || 'None'}`,
      ),
    '',
    '## 10. Dependency Analysis',
    dependencySnapshot
      ? `- **Nodes:** ${dependencySnapshot.nodes.length} | **Edges:** ${dependencySnapshot.edges.length} | **Affected Requirements:** ${dependencySnapshot.affectedRequirementIds.join(', ') || 'None'} | **Broken Dependencies:** ${dependencySnapshot.brokenDependencyIds.join(', ') || 'None'}`
      : '- No dependency graph snapshot generated yet.',
    '',
    '## 11. Unresolved Decisions',
    activeBaseline && activeBaseline.unresolvedDecisions.length > 0
      ? activeBaseline.unresolvedDecisions
          .map((d) => `- **${d.id}**: ${d.label} — ${d.explanation}`)
          .join('\n')
      : '- None',
    '',
    '## 12. Recommended Actions',
    ...recommendedActions.map((a) => `- ${a}`),
    '',
    '## 13. Approval History',
    approvalHistory.length > 0
      ? approvalHistory
          .map(
            (a) =>
              `- **${a.decidedAt}**: \`${a.targetType}\` \`${a.targetId}\` → **${a.decision.toUpperCase()}**${a.note ? ` (${a.note})` : ''}`,
          )
          .join('\n')
      : '- No recorded scope approval decisions yet.',
  ];

  return lines.join('\n');
}
