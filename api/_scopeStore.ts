import { randomUUID } from 'node:crypto';
import type { AIScopeSemanticHint } from '../rules/scopeChangeDetector';
import { buildDependencyImpactSnapshot } from '../rules/dependencyGraph';
import { buildScopeDriftReport } from '../rules/scopeDrift';
import { buildScopeIntelligenceReport } from '../rules/scopeReport';
import { allocateNextRequirementId } from '../rules/traceability';
import { buildBriefFromAnalysis } from '../src/lib/briefBuilder';
import type {
  ApprovalAuditRecord,
  BriefVersion,
  ContradictionFinding,
  DependencyImpactSnapshot,
  MissingDecision,
  Project,
  ProjectBrief,
  Requirement,
  ScopeBaseline,
  ScopeBoundaryItem,
  ScopeChangeImpact,
  ScopeChangeProposal,
  ScopeDriftReport,
  ScopeIntelligenceReport,
} from '../src/lib/types';

export interface ScopeStateBundle {
  baselines: ScopeBaseline[];
  activeBaseline: ScopeBaseline | null;
  proposals: ScopeChangeProposal[];
  dependencySnapshot: DependencyImpactSnapshot | null;
  drift: ScopeDriftReport | null;
  approvalHistory: ApprovalAuditRecord[];
  report: ScopeIntelligenceReport;
}

export interface ScopeDecisionInput {
  proposalId: string;
  decision: 'approved' | 'rejected' | 'needs_clarification';
  note?: string;
}

export type { AIScopeSemanticHint };

export function computeScopeProposalReview(params: {
  projectId: string;
  baseline: ScopeBaseline;
  baseVersion: BriefVersion;
  currentProposals: readonly ScopeChangeProposal[];
  decisions: readonly ScopeDecisionInput[];
  actorId: string;
  actorName: string;
}):
  | { ok: false; code: 'NOT_FOUND' | 'CONFLICT' | 'BAD_REQUEST'; message: string; status: number }
  | {
      ok: true;
      updatedProposals: ScopeChangeProposal[];
      nextRequirements: Requirement[];
      nextMissingDecisions: MissingDecision[];
      nextConflicts: ContradictionFinding[];
      nextBrief: ProjectBrief;
      auditRecords: ApprovalAuditRecord[];
      appliedCount: number;
      rejectedCount: number;
      clarificationCount: number;
    } {
  const { projectId, baseline, baseVersion, currentProposals, decisions, actorId, actorName } =
    params;

  if (decisions.length === 0) {
    return {
      ok: false,
      code: 'BAD_REQUEST',
      message: 'At least one review decision is required.',
      status: 400,
    };
  }

  const decisionMap = new Map(decisions.map((d) => [d.proposalId, d]));
  const proposalIds = new Set(currentProposals.map((p) => p.id));

  for (const dec of decisions) {
    if (!proposalIds.has(dec.proposalId)) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        message: `Scope change proposal ${dec.proposalId} was not found.`,
        status: 404,
      };
    }
  }

  const now = new Date().toISOString();
  const nextReqs: Requirement[] = baseVersion.requirementSnapshot.map((r) => ({ ...r }));
  const nextMissing: MissingDecision[] = [...baseVersion.missingSnapshot];
  const nextConflicts: ContradictionFinding[] = [...baseVersion.conflictSnapshot];
  const auditRecords: ApprovalAuditRecord[] = [];

  let appliedCount = 0;
  let rejectedCount = 0;
  let clarificationCount = 0;

  const usedIds = new Set<string>(nextReqs.map((r) => r.id));

  const updatedProposals: ScopeChangeProposal[] = currentProposals.map((prop) => {
    const dec = decisionMap.get(prop.id);
    if (!dec) return prop;

    const note = dec.note?.trim();

    if (dec.decision === 'approved') {
      if (prop.reviewStatus === 'approved') {
        return prop;
      }

      if (prop.classification === 'potential_conflict') {
        if (!note || note.length < 3) {
          throw new ConflictApprovalBlockedError(
            `Cannot approve potential conflict (${prop.conflictFinding?.id ?? prop.id}) without an explicit resolution explanation.`,
          );
        }
        if (prop.conflictFinding) {
          nextConflicts.push({
            ...prop.conflictFinding,
            resolutionStatus: 'resolved',
            decisionNote: note,
            decisionHistory: [
              ...prop.conflictFinding.decisionHistory,
              { status: 'resolved', note, decidedBy: 'User', decidedAt: now },
            ],
          });
        }
      }

      if (prop.classification === 'removed') {
        const removeIds = new Set(prop.relatedRequirementIds);
        if (removeIds.size === 0 && prop.originalRequirement) {
          removeIds.add(prop.originalRequirement.id);
        }
        for (let i = nextReqs.length - 1; i >= 0; i--) {
          if (removeIds.has(nextReqs[i]!.id)) {
            nextReqs.splice(i, 1);
          }
        }
      } else if (prop.classification === 'modified' && prop.proposedRequirement) {
        const targetId = prop.originalRequirement?.id ?? prop.relatedRequirementIds[0];
        const idx = nextReqs.findIndex((r) => r.id === targetId);
        const mergedReq: Requirement = {
          ...prop.proposedRequirement,
          id: targetId ?? prop.proposedRequirement.id,
          classification: 'Confirmed',
          approvalStatus: 'Approved',
          modificationHistory: [
            ...(idx >= 0 ? (nextReqs[idx]!.modificationHistory ?? []) : []),
            {
              timestamp: now,
              actor: 'User',
              action: 'Scope modification approved',
              previousValue: idx >= 0 ? nextReqs[idx]!.label : undefined,
              newValue: prop.proposedRequirement.label,
              note: note ?? `Approved by ${actorName}`,
            },
          ],
        };
        if (idx >= 0) {
          nextReqs[idx] = mergedReq;
        } else {
          nextReqs.push(mergedReq);
        }
      } else if (prop.proposedRequirement) {
        const finalId = usedIds.has(prop.proposedRequirement.id)
          ? allocateNextRequirementId(usedIds)
          : prop.proposedRequirement.id;
        usedIds.add(finalId);
        nextReqs.push({
          ...prop.proposedRequirement,
          id: finalId,
          classification: 'Confirmed',
          approvalStatus: 'Approved',
          modificationHistory: [
            ...(prop.proposedRequirement.modificationHistory ?? []),
            {
              timestamp: now,
              actor: 'User',
              action: 'Scope addition approved',
              newValue: prop.proposedRequirement.label,
              note: note ?? `Approved by ${actorName}`,
            },
          ],
        });
      }

      appliedCount += 1;
      auditRecords.push({
        id: `apr-${randomUUID()}`,
        projectId,
        targetType: 'scope_proposal',
        targetId: prop.id,
        decision: 'approved',
        note,
        decidedBy: actorId,
        decidedAt: now,
      });

      return {
        ...prop,
        reviewStatus: 'approved',
        reviewNote: note,
        reviewedBy: actorName,
        reviewedAt: now,
      };
    }

    if (dec.decision === 'rejected') {
      rejectedCount += 1;
    } else {
      clarificationCount += 1;
    }

    auditRecords.push({
      id: `apr-${randomUUID()}`,
      projectId,
      targetType: 'scope_proposal',
      targetId: prop.id,
      decision: dec.decision,
      note,
      decidedBy: actorId,
      decidedAt: now,
    });

    return {
      ...prop,
      reviewStatus: dec.decision,
      reviewNote: note,
      reviewedBy: actorName,
      reviewedAt: now,
    };
  });

  const nextBrief = buildBriefFromAnalysis(
    baseVersion.briefSnapshot.projectType,
    nextReqs,
    nextMissing,
  );

  // Also ensure unchanged baseline items stay reflected if version didn't diverge
  void baseline;

  return {
    ok: true,
    updatedProposals,
    nextRequirements: nextReqs,
    nextMissingDecisions: nextMissing,
    nextConflicts,
    nextBrief,
    auditRecords,
    appliedCount,
    rejectedCount,
    clarificationCount,
  };
}

export class ConflictApprovalBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictApprovalBlockedError';
  }
}

export function assembleScopeStateBundle(params: {
  project: Project;
  baselines: ScopeBaseline[];
  proposals: ScopeChangeProposal[];
  dependencySnapshot: DependencyImpactSnapshot | null;
  approvalHistory: ApprovalAuditRecord[];
}): ScopeStateBundle {
  const sortedBaselines = [...params.baselines].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const activeBaseline = sortedBaselines.find((b) => b.status === 'approved') ?? null;

  const relevantProposals = activeBaseline
    ? params.proposals.filter((p) => p.baselineId === activeBaseline.id)
    : params.proposals;

  const dependencySnapshot =
    params.dependencySnapshot ??
    (activeBaseline
      ? buildDependencyImpactSnapshot({
          projectId: params.project.id,
          baseline: activeBaseline,
          proposals: relevantProposals,
        })
      : null);

  const drift = activeBaseline
    ? buildScopeDriftReport({
        projectId: params.project.id,
        baseline: activeBaseline,
        proposals: relevantProposals,
        dependencySnapshot,
      })
    : null;

  const report = buildScopeIntelligenceReport({
    project: params.project,
    activeBaseline,
    drift,
    proposals: relevantProposals,
    dependencySnapshot,
    approvalHistory: params.approvalHistory,
  });

  return {
    baselines: sortedBaselines,
    activeBaseline,
    proposals: [...params.proposals].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    dependencySnapshot,
    drift,
    approvalHistory: [...params.approvalHistory].sort((a, b) =>
      b.decidedAt.localeCompare(a.decidedAt),
    ),
    report,
  };
}

export function mapBaselineRow(
  row: Record<string, unknown>,
  reqRows: readonly Record<string, unknown>[],
): ScopeBaseline {
  const approvedRequirements = reqRows
    .map((r) => r.requirement_snapshot as Requirement)
    .filter(Boolean);

  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceVersionId: String(row.source_version_id),
    sourceVersionNumber: Number(row.source_version_number),
    name: String(row.name),
    status: row.status as ScopeBaseline['status'],
    createdBy: String(row.created_by),
    createdByName: String(row.created_by_name),
    approvedAt: typeof row.approved_at === 'string' ? row.approved_at : undefined,
    approvedBy: typeof row.approved_by === 'string' ? row.approved_by : undefined,
    rejectionReason: typeof row.rejection_reason === 'string' ? row.rejection_reason : undefined,
    supersededAt: typeof row.superseded_at === 'string' ? row.superseded_at : undefined,
    supersededByBaselineId:
      typeof row.superseded_by_baseline_id === 'string' ? row.superseded_by_baseline_id : undefined,
    approvedRequirements,
    unclearRequirements: (row.unclear_requirements as Requirement[]) ?? [],
    unresolvedDecisions: (row.unresolved_decisions as MissingDecision[]) ?? [],
    scopeInclusions: (row.scope_inclusions as ScopeBoundaryItem[]) ?? [],
    scopeExclusions: (row.scope_exclusions as ScopeBoundaryItem[]) ?? [],
    createdAt: String(row.created_at),
  };
}

export function mapImpactRow(row: Record<string, unknown>): ScopeChangeImpact {
  return {
    id: String(row.id),
    proposalId: String(row.proposal_id),
    projectId: String(row.project_id),
    baselineId: String(row.baseline_id),
    overallRating: row.overall_rating as ScopeChangeImpact['overallRating'],
    dimensions: (row.dimensions as ScopeChangeImpact['dimensions']) ?? [],
    affectedRequirementIds: (row.affected_requirement_ids as string[]) ?? [],
    derivedTechnicalImplications: (row.derived_technical_implications as string[]) ?? [],
    suggestedConsiderations: (row.suggested_considerations as string[]) ?? [],
    unresolvedDecisions: (row.unresolved_decisions as string[]) ?? [],
    createdAt: String(row.created_at),
  };
}

export function mapProposalRow(
  row: Record<string, unknown>,
  impact?: ScopeChangeImpact,
): ScopeChangeProposal {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    baselineId: String(row.baseline_id),
    sourceType: row.source_type as ScopeChangeProposal['sourceType'],
    sourceId: typeof row.source_id === 'string' ? row.source_id : undefined,
    sourceLabel: typeof row.source_label === 'string' ? row.source_label : undefined,
    classification: row.classification as ScopeChangeProposal['classification'],
    relatedRequirementIds: (row.related_requirement_ids as string[]) ?? [],
    originalRequirement: (row.original_requirement as Requirement | null) ?? undefined,
    proposedRequirement: (row.proposed_requirement as Requirement | null) ?? undefined,
    evidenceQuote: typeof row.evidence_quote === 'string' ? row.evidence_quote : null,
    verificationStatus: row.verification_status as ScopeChangeProposal['verificationStatus'],
    confidence: row.confidence as ScopeChangeProposal['confidence'],
    explanation: String(row.explanation),
    conflictFinding: (row.conflict_finding as ContradictionFinding | null) ?? undefined,
    reviewStatus: row.review_status as ScopeChangeProposal['reviewStatus'],
    reviewNote: typeof row.review_note === 'string' ? row.review_note : undefined,
    reviewedBy: typeof row.reviewed_by === 'string' ? row.reviewed_by : undefined,
    reviewedAt: typeof row.reviewed_at === 'string' ? row.reviewed_at : undefined,
    impact,
    createdAt: String(row.created_at),
  };
}

export function mapDependencySnapshotRow(row: Record<string, unknown>): DependencyImpactSnapshot {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    baselineId: typeof row.baseline_id === 'string' ? row.baseline_id : undefined,
    nodes: (row.nodes as DependencyImpactSnapshot['nodes']) ?? [],
    edges: (row.edges as DependencyImpactSnapshot['edges']) ?? [],
    affectedRequirementIds: (row.affected_requirement_ids as string[]) ?? [],
    brokenDependencyIds: (row.broken_dependency_ids as string[]) ?? [],
    unresolvedDependencyIds: (row.unresolved_dependency_ids as string[]) ?? [],
    createdAt: String(row.created_at),
  };
}

export function mapApprovalRecordRow(row: Record<string, unknown>): ApprovalAuditRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    analysisId: typeof row.analysis_id === 'string' ? row.analysis_id : undefined,
    clientResponseId:
      typeof row.client_response_id === 'string' ? row.client_response_id : undefined,
    targetType: row.target_type as ApprovalAuditRecord['targetType'],
    targetId: String(row.target_id),
    decision: row.decision as ApprovalAuditRecord['decision'],
    note: typeof row.note === 'string' ? row.note : undefined,
    decidedBy: typeof row.decided_by === 'string' ? row.decided_by : undefined,
    decidedAt: String(row.decided_at),
  };
}
