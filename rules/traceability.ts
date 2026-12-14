import type {
  AnalysisTrustSummary,
  ApprovalStatus,
  ContradictionFinding,
  DetectionOrigin,
  MissingDecision,
  QuestionPriority,
  Requirement,
  RequirementDependency,
  VerificationSummary,
} from '../src/lib/types';

export const CANONICAL_REQ_ID_RE = /^REQ-(\d{3,})$/;

export interface TraceabilityOptions {
  sourceDocumentId?: string;
  defaultOrigin?: DetectionOrigin;
  timestamp?: string;
  replyRound?: number;
}

export function isCanonicalRequirementId(id: string): boolean {
  return CANONICAL_REQ_ID_RE.test(id);
}

/**
 * Allocates the next collision-safe REQ-XXX identifier higher than any existing REQ-XXX ID.
 */
export function allocateNextRequirementId(existingIds: Iterable<string>): string {
  let maxSeq = 0;
  for (const id of existingIds) {
    const match = CANONICAL_REQ_ID_RE.exec(id);
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return `REQ-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function inferPriorityForRequirement(req: Requirement): QuestionPriority {
  if (req.priority) return req.priority;
  const cat = req.category.toLowerCase();
  if (cat === 'timeline' || cat === 'scope' || cat === 'constraint') {
    return 'high';
  }
  if (req.classification === 'Unclear' && (cat === 'performance' || cat === 'quality')) {
    return 'high';
  }
  if (cat === 'deliverable' || cat === 'responsibility' || cat === 'design') {
    return 'medium';
  }
  return 'low';
}

function defaultApprovalStatus(req: Requirement, origin: DetectionOrigin): ApprovalStatus {
  if (req.approvalStatus) return req.approvalStatus;
  if (origin === 'User') return 'Approved';
  if (origin === 'AI') return 'Pending';
  return req.classification === 'Confirmed' ? 'Approved' : 'Pending';
}

/**
 * Derives explicit dependencies for a requirement against MissingDecisions and sibling requirements
 * without ever inferring or promoting missing decisions into Confirmed facts.
 */
export function deriveRequirementDependencies(
  req: Requirement,
  allRequirements: readonly Requirement[],
  missingDecisions: readonly MissingDecision[],
): RequirementDependency[] {
  const existing = [...(req.dependencies ?? [])];
  const addUnique = (dep: RequirementDependency) => {
    const exists = existing.some(
      (item) =>
        item.relationship === dep.relationship &&
        ((item.targetId && dep.targetId && item.targetId === dep.targetId) ||
          item.targetLabel.toLowerCase() === dep.targetLabel.toLowerCase()),
    );
    if (!exists) {
      existing.push(dep);
    }
  };

  const haystack = `${req.label} ${req.sourceQuote ?? ''}`.toLowerCase();

  if (/\b(?:payment|checkout|billing|donation|cart)\b/i.test(haystack)) {
    const missingPay = missingDecisions.find(
      (m) => m.id.includes('payment') || /\bpayment\b/i.test(m.label),
    );
    const providerSibling = allRequirements.find(
      (other) =>
        other.id !== req.id &&
        other.classification === 'Confirmed' &&
        /\b(?:payment provider|gateway|merchant|checkout)\b/i.test(other.label),
    );
    addUnique({
      targetId: missingPay?.id ?? providerSibling?.id,
      targetLabel: missingPay?.label ?? providerSibling?.label ?? 'Payment provider selection',
      relationship: 'depends_on',
      note: 'Payment capability depends on confirming the payment provider and transaction flow.',
      satisfied: !missingPay,
    });
  }

  if (
    /\b(?:auth|authentication|login|account|sign[-\s]?in|roles?|permissions?)\b/i.test(haystack)
  ) {
    const missingAuth = missingDecisions.find(
      (m) => m.id.includes('auth') || m.id.includes('roles') || /\bauth|roles\b/i.test(m.label),
    );
    const roleSibling = allRequirements.find(
      (other) =>
        other.id !== req.id &&
        other.classification === 'Confirmed' &&
        /\broles?\b/i.test(other.label),
    );
    if (missingAuth || roleSibling) {
      addUnique({
        targetId: missingAuth?.id ?? roleSibling?.id,
        targetLabel: missingAuth?.label ?? roleSibling?.label ?? 'Account & authentication model',
        relationship: 'depends_on',
        note: 'Access flows depend on confirming user roles and authentication requirements.',
        satisfied: !missingAuth,
      });
    }
  }

  if (
    /\b(?:hosting|deploy|deployment|postgresql|mysql|mongodb|backend|server|database)\b/i.test(
      haystack,
    )
  ) {
    const missingHost = missingDecisions.find(
      (m) =>
        m.id.includes('hosting') ||
        m.id.includes('deployment') ||
        m.id.includes('backend') ||
        /\bhosting|deployment\b/i.test(m.label),
    );
    if (missingHost) {
      addUnique({
        targetId: missingHost.id,
        targetLabel: missingHost.label,
        relationship: 'depends_on',
        note: 'Deployment and runtime setup depend on confirming hosting ownership.',
        satisfied: false,
      });
    }
  }

  if (/\b(?:pages?|sitemap|landing)\b/i.test(haystack) && req.category !== 'responsibility') {
    const missingContent = missingDecisions.find((m) => m.id.endsWith('-content'));
    if (missingContent) {
      addUnique({
        targetId: missingContent.id,
        targetLabel: missingContent.label,
        relationship: 'relates_to',
        note: 'Page completion relies on confirming written copy and media ownership.',
        satisfied: false,
      });
    }
  }

  return existing;
}

/**
 * Enriches extracted requirements with collision-safe REQ-XXX IDs, provenance origin,
 * approval status, dependencies, and modification history without overwriting existing IDs.
 */
export function applyRequirementTraceability(
  requirements: readonly Requirement[],
  missingDecisions: readonly MissingDecision[],
  options: TraceabilityOptions = {},
): Requirement[] {
  const timestamp = options.timestamp ?? new Date().toISOString();
  const sourceDocumentId = options.sourceDocumentId ?? 'initial-request';
  const defaultOrigin = options.defaultOrigin ?? 'Rules';

  const usedIds = new Set<string>(
    requirements.map((r) => r.id).filter((id) => isCanonicalRequirementId(id)),
  );

  // Assign deterministic order only for items that do not yet carry a canonical REQ-XXX ID.
  const unassignedIndices = requirements
    .map((req, index) => ({ req, index }))
    .filter(({ req }) => !isCanonicalRequirementId(req.id))
    .sort((a, b) => {
      const startA = a.req.sourceSpan?.start ?? Number.MAX_SAFE_INTEGER;
      const startB = b.req.sourceSpan?.start ?? Number.MAX_SAFE_INTEGER;
      if (startA !== startB) return startA - startB;
      if (a.req.classification !== b.req.classification) {
        return a.req.classification.localeCompare(b.req.classification);
      }
      return a.req.label.localeCompare(b.req.label);
    });

  const assignedIdByIndex = new Map<number, string>();
  for (const { req, index } of unassignedIndices) {
    const nextId = allocateNextRequirementId(usedIds);
    usedIds.add(nextId);
    assignedIdByIndex.set(index, nextId);
    void req;
  }

  const withIds: Requirement[] = requirements.map((req, index) => {
    const stableId = assignedIdByIndex.get(index) ?? req.id;
    const origin: DetectionOrigin = req.origin ?? (req.id.startsWith('ai-') ? 'AI' : defaultOrigin);
    const approvalStatus = defaultApprovalStatus(req, origin);
    const createdAt = req.createdAt ?? timestamp;
    const sourceDocId = req.sourceDocumentId ?? sourceDocumentId;
    const originalSource =
      req.originalSource ??
      (origin === 'User'
        ? 'user_edit'
        : sourceDocId === 'client-reply'
          ? 'client_reply'
          : 'initial_request');
    const confirmationState =
      req.confirmationState ??
      (approvalStatus === 'Rejected'
        ? 'rejected'
        : req.classification === 'Confirmed' && approvalStatus === 'Approved'
          ? sourceDocId === 'client-reply'
            ? 'confirmed_in_reply'
            : 'initially_confirmed'
          : 'still_unresolved');
    const confirmedAt =
      req.confirmedAt ??
      (confirmationState === 'initially_confirmed' ||
      confirmationState === 'confirmed_in_reply' ||
      confirmationState === 'modified_in_reply'
        ? createdAt
        : undefined);
    const confirmedInRound =
      req.confirmedInRound ??
      (confirmationState === 'initially_confirmed'
        ? 0
        : confirmationState === 'confirmed_in_reply' || confirmationState === 'modified_in_reply'
          ? (options.replyRound ?? 1)
          : undefined);
    const history =
      req.modificationHistory && req.modificationHistory.length > 0
        ? req.modificationHistory
        : [
            {
              timestamp: createdAt,
              actor: origin,
              action: 'extracted',
              newValue: req.sourceQuote ?? req.label,
              note: `Extracted as ${req.classification} (${req.verificationStatus}).`,
            },
          ];

    return {
      ...req,
      id: stableId,
      sourceDocumentId: sourceDocId,
      origin,
      originalSource,
      confirmationState,
      confirmedAt,
      confirmedInRound,
      priority: inferPriorityForRequirement(req),
      approvalStatus,
      createdAt,
      modificationHistory: history,
    };
  });

  return withIds.map((req) => ({
    ...req,
    dependencies: deriveRequirementDependencies(req, withIds, missingDecisions),
  }));
}

/**
 * Computes provenance and verification trust metrics for display in the workspace.
 * Never invents an arbitrary single-request accuracy percentage.
 */
export function buildTrustSummary(
  requirements: readonly Requirement[],
  missingDecisions: readonly MissingDecision[],
  conflicts: readonly ContradictionFinding[],
  verification: VerificationSummary,
  options: { rulesOnlyFallback?: boolean } = {},
): AnalysisTrustSummary {
  const aiItems = requirements.filter((r) => r.origin === 'AI');
  const aiProposedCount = aiItems.length;
  // Never treat schema-validated AI output as verified unless quote verification actually passed.
  const aiProposalsVerifiedCount = aiItems.filter(
    (r) => r.verificationStatus === 'verified' && Boolean(r.sourceQuote),
  ).length;
  const aiProposalsDemotedCount = verification.demotedCount;
  const aiProposalsRejectedCount = verification.discardedCount;

  const ruleGeneratedCount = requirements.filter((r) => (r.origin ?? 'Rules') === 'Rules').length;
  const userEditedCount = requirements.filter(
    (r) =>
      r.origin === 'User' || (r.modificationHistory ?? []).some((entry) => entry.actor === 'User'),
  ).length;
  const verifiedEvidenceCount =
    requirements.filter((r) => r.verificationStatus === 'verified').length +
    conflicts.filter((c) => c.verificationStatus === 'verified').length;
  const evidenceDenominator = requirements.length + conflicts.length + aiProposalsRejectedCount;
  const evidenceVerificationRate =
    evidenceDenominator > 0 ? verifiedEvidenceCount / evidenceDenominator : null;

  const rejectedOrDowngradedCount = verification.demotedCount + verification.discardedCount;
  const unresolvedConflictsCount = conflicts.filter(
    (c) => c.resolutionStatus === 'unresolved',
  ).length;

  return {
    totalFindings: requirements.length + missingDecisions.length + conflicts.length,
    totalRequirementsExtracted: requirements.length,
    aiProposedCount,
    aiProposalsVerifiedCount,
    aiProposalsDemotedCount,
    aiProposalsRejectedCount,
    ruleGeneratedCount,
    userEditedCount,
    verifiedEvidenceCount,
    evidenceVerificationNumerator: verifiedEvidenceCount,
    evidenceVerificationDenominator: evidenceDenominator,
    evidenceVerificationRate,
    rejectedOrDowngradedCount,
    unresolvedConflictsCount,
    rulesOnlyFallback: options.rulesOnlyFallback ?? false,
  };
}
