import { z } from 'zod';
import type {
  ActivityEvent,
  AnalysisObservability,
  AnalysisResult,
  AnalysisTrustSummary,
  AnalyzeRequest,
  AnswerSheetPayload,
  AnswerSheetQuestion,
  BriefVersion,
  ClientChangeProposal,
  ClientPortalView,
  ClientQuestion,
  ClientSubmission,
  ConflictDecisionEntry,
  ContradictionFinding,
  DependencyGraphEdge,
  DependencyGraphNode,
  DependencyImpactSnapshot,
  DimensionImpact,
  DocumentExtractionMetadata,
  DocumentSegment,
  ExtractedEntity,
  MissingDecision,
  ModificationHistoryEntry,
  Project,
  ProjectBrief,
  ReplyMergeProposal,
  Requirement,
  RequirementDependency,
  SavedAnalysis,
  ScopeBaseline,
  ScopeBoundaryItem,
  ScopeChangeImpact,
  ScopeChangeProposal,
  ShareLink,
  SharePermissions,
  SpecificationDocType,
  SpecificationDocument,
  SpecificationSection,
  SupportedDocumentFormat,
  UserProfile,
  UserStoryItem,
  VerificationSummary,
} from './types';

export const ProjectTypeSchema = z.enum(['website', 'app', 'design', 'content', 'other']);

export const ClassificationSchema = z.enum(['Confirmed', 'Unclear', 'Missing']);

export const VerificationStatusSchema = z.enum(['verified', 'unverified', 'rejected']);

export const QuestionPrioritySchema = z.enum(['high', 'medium', 'low']);

export const AnalysisModeSchema = z.enum(['ai-assisted', 'rules-only']);

export const ReviewLevelSchema = z.enum(['full', 'rules_only']);

export const AnalysisObservabilitySchema: z.ZodType<AnalysisObservability> = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  aiAttempted: z.boolean(),
  aiSucceeded: z.boolean(),
  fallbackUsed: z.boolean(),
  schemaValidationStatus: z.enum(['passed', 'retried_passed', 'failed', 'skipped']),
  durationMs: z.number().nonnegative(),
});

export const ExtractionTypeSchema = z.enum([
  'number',
  'quantity',
  'date',
  'currency',
  'duration',
  'technology',
]);

export const SourceSpanSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

export const SourceOccurrenceSchema = z.object({
  quote: z.string().min(1),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

export const ExtractedEntitySchema: z.ZodType<ExtractedEntity> = z.object({
  id: z.string().min(1),
  type: ExtractionTypeSchema,
  subtype: z.string().min(1).optional(),
  value: z.union([z.string(), z.number()]),
  unit: z.string().min(1).optional(),
  sourceQuote: z.string().min(1),
  startIndex: z.number().int().nonnegative(),
  endIndex: z.number().int().nonnegative(),
  interpretationStatus: z.enum(['explicit', 'uncertain']),
  interpretationNote: z.string().min(1).optional(),
});

export const VerificationSummarySchema: z.ZodType<VerificationSummary> = z.object({
  totalChecked: z.number().int().nonnegative(),
  verifiedCount: z.number().int().nonnegative(),
  demotedCount: z.number().int().nonnegative(),
  discardedCount: z.number().int().nonnegative(),
  allConfirmedVerified: z.boolean(),
});

export const DetectionOriginSchema = z.enum(['Rules', 'AI', 'User']);

export const ApprovalStatusSchema = z.enum(['Pending', 'Approved', 'Rejected']);

export const RequirementDependencySchema: z.ZodType<RequirementDependency> = z.object({
  targetId: z.string().min(1).optional(),
  targetLabel: z.string().min(1),
  relationship: z.enum(['depends_on', 'blocked_by', 'relates_to']),
  note: z.string().min(1),
  satisfied: z.boolean(),
});

export const ModificationHistoryEntrySchema: z.ZodType<ModificationHistoryEntry> = z.object({
  timestamp: z.string().min(1),
  actor: DetectionOriginSchema,
  action: z.string().min(1),
  field: z.string().min(1).optional(),
  previousValue: z.string().optional(),
  newValue: z.string().optional(),
  note: z.string().min(1).optional(),
});

export const AnalysisTrustSummarySchema: z.ZodType<AnalysisTrustSummary> = z.object({
  totalFindings: z.number().int().nonnegative(),
  totalRequirementsExtracted: z.number().int().nonnegative().optional(),
  aiProposedCount: z.number().int().nonnegative(),
  aiProposalsVerifiedCount: z.number().int().nonnegative().optional(),
  aiProposalsDemotedCount: z.number().int().nonnegative().optional(),
  aiProposalsRejectedCount: z.number().int().nonnegative().optional(),
  ruleGeneratedCount: z.number().int().nonnegative(),
  userEditedCount: z.number().int().nonnegative(),
  verifiedEvidenceCount: z.number().int().nonnegative(),
  evidenceVerificationNumerator: z.number().int().nonnegative().optional(),
  evidenceVerificationDenominator: z.number().int().nonnegative().optional(),
  evidenceVerificationRate: z.number().min(0).max(1).nullable().optional(),
  rejectedOrDowngradedCount: z.number().int().nonnegative(),
  unresolvedConflictsCount: z.number().int().nonnegative(),
  rulesOnlyFallback: z.boolean().optional(),
});

export const RequirementOriginalSourceSchema = z.enum([
  'initial_request',
  'client_reply',
  'user_edit',
]);

export const RequirementConfirmationStateSchema = z.enum([
  'initially_confirmed',
  'confirmed_in_reply',
  'modified_in_reply',
  'still_unresolved',
  'rejected',
]);

export const RequirementSchema: z.ZodType<Requirement> = z
  .object({
    id: z.string().min(1),
    category: z.string().min(1),
    classification: ClassificationSchema,
    label: z.string().min(1),
    sourceQuote: z.string().nullable(),
    explanation: z.string().min(1),
    suggestedClarification: z.string().min(1).optional(),
    verificationStatus: VerificationStatusSchema,
    sourceSpan: SourceSpanSchema.optional(),
    sourceOccurrences: z.array(SourceOccurrenceSchema).optional(),
    sourceDocumentId: z.string().min(1).optional(),
    origin: DetectionOriginSchema.optional(),
    originalSource: RequirementOriginalSourceSchema.optional(),
    confirmationState: RequirementConfirmationStateSchema.optional(),
    confirmedAt: z.string().min(1).optional(),
    confirmedInRound: z.number().int().nonnegative().optional(),
    priority: QuestionPrioritySchema.optional(),
    approvalStatus: ApprovalStatusSchema.optional(),
    dependencies: z.array(RequirementDependencySchema).optional(),
    createdAt: z.string().min(1).optional(),
    modificationHistory: z.array(ModificationHistoryEntrySchema).optional(),
  })
  .superRefine((item, ctx) => {
    if (item.classification === 'Confirmed' && (!item.sourceQuote || !item.sourceQuote.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sourceQuote'],
        message: 'Confirmed requirements must include a non-empty verbatim sourceQuote.',
      });
    }

    if (item.classification === 'Missing' && item.sourceQuote !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sourceQuote'],
        message: 'Missing items must not contain fabricated sourceQuotes (must be null).',
      });
    }
  });

export const MissingDecisionSchema: z.ZodType<MissingDecision> = z.object({
  id: z.string().min(1),
  category: z.string().min(1),
  classification: z.literal('Missing'),
  label: z.string().min(1),
  sourceQuote: z.null(),
  explanation: z.string().min(1),
  priority: QuestionPrioritySchema,
});

export const ClientQuestionSchema: z.ZodType<ClientQuestion> = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  priority: QuestionPrioritySchema,
  explanation: z.string().min(1),
  relatedItemId: z.string().min(1).optional(),
});

export const ProjectBriefSchema: z.ZodType<ProjectBrief> = z.object({
  projectType: ProjectTypeSchema,
  summary: z.string().min(1),
  objectives: z.array(z.string().min(1)),
  deliverables: z.array(z.string().min(1)),
  constraints: z.array(z.string().min(1)),
  timeline: z.string().min(1),
  responsibilities: z.array(z.string().min(1)),
  confirmedItems: z.array(RequirementSchema),
  unclearItems: z.array(RequirementSchema),
  missingDecisions: z.array(MissingDecisionSchema),
});

export const ConflictCategorySchema = z.enum([
  'direct_contradiction',
  'numeric_conflict',
  'mutually_exclusive',
  'timeline_inconsistency',
  'budget_scope_tension',
  'technical_conflict',
  'conditional_conflict',
]);

export const ConflictSeveritySchema = z.enum(['critical', 'high', 'medium', 'low']);

export const ConflictResolutionStatusSchema = z.enum(['unresolved', 'resolved', 'not_a_conflict']);

export const ConflictDecisionEntrySchema: z.ZodType<ConflictDecisionEntry> = z.object({
  status: ConflictResolutionStatusSchema,
  note: z.string().min(1),
  decidedBy: z.literal('User'),
  decidedAt: z.string().min(1),
});

export const ContradictionFindingSchema: z.ZodType<ContradictionFinding> = z.object({
  id: z.string().min(1),
  category: ConflictCategorySchema,
  isPotentialRisk: z.boolean().optional(),
  severity: ConflictSeveritySchema,
  firstStatement: z.string().min(1),
  secondStatement: z.string().min(1),
  firstQuote: z.string().min(1),
  secondQuote: z.string().min(1),
  firstSpan: SourceSpanSchema.optional(),
  secondSpan: SourceSpanSchema.optional(),
  explanation: z.string().min(1),
  recommendedQuestion: z.string().min(1),
  origin: z.enum(['rules', 'ai']),
  verificationStatus: VerificationStatusSchema,
  resolutionStatus: ConflictResolutionStatusSchema,
  decisionNote: z.string().min(1).optional(),
  decisionHistory: z.array(ConflictDecisionEntrySchema),
});

export const AnalysisResultSchema: z.ZodType<AnalysisResult> = z.object({
  status: z.literal('success').optional(),
  originalText: z.string(),
  projectType: ProjectTypeSchema,
  mode: AnalysisModeSchema,
  reviewLevel: ReviewLevelSchema,
  requirements: z.array(RequirementSchema),
  missingDecisions: z.array(MissingDecisionSchema),
  extractedEntities: z.array(ExtractedEntitySchema),
  conflicts: z.array(ContradictionFindingSchema).optional(),
  trustSummary: AnalysisTrustSummarySchema.optional(),
  questions: z.array(ClientQuestionSchema),
  brief: ProjectBriefSchema,
  verification: VerificationSummarySchema,
  observability: AnalysisObservabilitySchema.optional(),
  warnings: z.array(z.string()),
  analyzedAt: z.string().datetime(),
});

export const DEFAULT_MAX_INPUT_CHARS = 10_000;

export function createAnalyzeRequestSchema(
  maxChars = DEFAULT_MAX_INPUT_CHARS,
): z.ZodType<AnalyzeRequest> {
  return z.object({
    text: z
      .string()
      .trim()
      .min(1, 'Request text is required.')
      .max(maxChars, `Request text must not exceed ${maxChars} characters.`),
    projectType: ProjectTypeSchema.optional(),
  });
}

export const AnalyzeRequestSchema = createAnalyzeRequestSchema();

export const ReplyMergeProposalSchema: z.ZodType<ReplyMergeProposal> = z.object({
  id: z.string().min(1),
  kind: z.enum(['new', 'contradiction', 'resolution']),
  proposedRequirement: RequirementSchema,
  existingRequirement: RequirementSchema.optional(),
  resolvesMissingIds: z.array(z.string().min(1)),
  contradictionNote: z.string().min(1).optional(),
  status: z.enum(['pending', 'approved', 'rejected']),
});

// ============================================================
// P1 Zod Schemas
// ============================================================

export const ProjectStatusSchema = z.enum(['draft', 'active', 'completed', 'archived']);

export const UserProfileSchema: z.ZodType<UserProfile> = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  displayName: z.string().max(120),
  avatarUrl: z.string().url().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const ProjectSchema: z.ZodType<Project> = z.object({
  id: z.string().min(1),
  ownerId: z.string().min(1),
  name: z.string().trim().min(1).max(160),
  description: z.string().max(2_000),
  projectType: ProjectTypeSchema,
  clientName: z.string().trim().max(160).optional(),
  status: ProjectStatusSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const CreateProjectInputSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required.').max(160),
  description: z.string().trim().max(2_000).default(''),
  projectType: ProjectTypeSchema,
  clientName: z.string().trim().max(160).optional(),
  status: ProjectStatusSchema.default('draft'),
});

export const UpdateProjectInputSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(2_000).optional(),
  projectType: ProjectTypeSchema.optional(),
  clientName: z.string().trim().max(160).nullable().optional(),
  status: ProjectStatusSchema.optional(),
});

export const SavedAnalysisSchema: z.ZodType<SavedAnalysis> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  createdBy: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  originalText: z.string(),
  projectType: ProjectTypeSchema,
  mode: AnalysisModeSchema,
  reviewLevel: ReviewLevelSchema,
  result: AnalysisResultSchema,
  editableBrief: ProjectBriefSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const BriefVersionSchema: z.ZodType<BriefVersion> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  analysisId: z.string().min(1).optional(),
  parentVersionId: z.string().min(1).optional(),
  versionNumber: z.number().int().positive(),
  authorId: z.string().min(1),
  authorName: z.string().min(1),
  description: z.string().trim().min(1).max(300),
  changeSummary: z.string().max(1_000),
  approvalStatus: z.enum(['draft', 'approved', 'superseded']),
  briefSnapshot: ProjectBriefSchema,
  requirementSnapshot: z.array(RequirementSchema),
  missingSnapshot: z.array(MissingDecisionSchema),
  conflictSnapshot: z.array(ContradictionFindingSchema),
  createdAt: z.string().min(1),
});

export const SharePermissionsSchema: z.ZodType<SharePermissions> = z.object({
  readOnly: z.boolean(),
  answerQuestions: z.boolean(),
  approveRequirements: z.boolean(),
});

export const ShareLinkSchema: z.ZodType<ShareLink> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  analysisId: z.string().min(1).optional(),
  createdBy: z.string().min(1),
  label: z.string().trim().min(1).max(160),
  tokenHash: z.string().min(16),
  permissions: SharePermissionsSchema,
  expiresAt: z.string().min(1),
  revokedAt: z.string().optional(),
  lastAccessedAt: z.string().optional(),
  createdAt: z.string().min(1),
});

export const ClientChangeProposalSchema: z.ZodType<ClientChangeProposal> = z.object({
  id: z.string().min(1),
  kind: z.enum(['answer_requirement', 'new_requirement', 'contradiction', 'client_decision']),
  targetRequirementId: z.string().min(1).optional(),
  summary: z.string().min(1),
  proposedRequirement: RequirementSchema.optional(),
  existingRequirement: RequirementSchema.optional(),
  resolvesMissingIds: z.array(z.string().min(1)),
  contradictionNote: z.string().min(1).optional(),
  reviewStatus: z.enum(['pending', 'approved', 'rejected']),
  reviewNote: z.string().optional(),
  reviewedAt: z.string().optional(),
});

export const ClientSubmissionInputSchema = z.object({
  responderName: z.string().trim().min(1, 'Your name is required.').max(120),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        questionText: z.string().min(1).max(500),
        answer: z.string().trim().max(2_000),
      }),
    )
    .max(25)
    .default([]),
  additionalNotes: z.string().trim().max(5_000).default(''),
  requirementDecisions: z
    .array(
      z.object({
        requirementId: z.string().min(1),
        decision: z.enum(['approved', 'rejected', 'suggested_edit']),
        note: z.string().trim().max(500).optional(),
      }),
    )
    .max(50)
    .default([]),
});

export const ClientSubmissionSchema: z.ZodType<ClientSubmission> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  analysisId: z.string().min(1).optional(),
  shareLinkId: z.string().min(1).optional(),
  responderName: z.string().min(1),
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      questionText: z.string().min(1),
      answer: z.string(),
    }),
  ),
  additionalNotes: z.string(),
  requirementDecisions: z.array(
    z.object({
      requirementId: z.string().min(1),
      decision: z.enum(['approved', 'rejected', 'suggested_edit']),
      note: z.string().optional(),
    }),
  ),
  proposals: z.array(ClientChangeProposalSchema),
  status: z.enum(['pending_review', 'partially_reviewed', 'completed']),
  createdAt: z.string().min(1),
  reviewedAt: z.string().optional(),
});

export const ClientPortalViewSchema: z.ZodType<ClientPortalView> = z.object({
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  projectDescription: z.string(),
  projectType: ProjectTypeSchema,
  permissions: SharePermissionsSchema,
  expiresAt: z.string().min(1),
  briefSummary: z.string(),
  confirmedRequirements: z.array(
    z.object({
      id: z.string().min(1),
      category: z.string().min(1),
      label: z.string().min(1),
      sourceQuote: z.string().min(1),
      approvalStatus: ApprovalStatusSchema.optional(),
    }),
  ),
  unresolvedDecisions: z.array(
    z.object({
      id: z.string().min(1),
      category: z.string().min(1),
      label: z.string().min(1),
    }),
  ),
  questions: z.array(
    z.object({
      id: z.string().min(1),
      question: z.string().min(1),
      priority: QuestionPrioritySchema,
    }),
  ),
  previousSubmissionsCount: z.number().int().nonnegative(),
});

export const ActivityEventSchema: z.ZodType<ActivityEvent> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  actor: z.string().min(1),
  actorId: z.string().min(1).optional(),
  eventType: z.enum([
    'project_created',
    'project_updated',
    'project_duplicated',
    'project_archived',
    'analysis_completed',
    'analysis_deleted',
    'requirement_added',
    'requirement_edited',
    'requirement_approved',
    'requirement_rejected',
    'conflict_resolved',
    'client_question_submitted',
    'client_response_received',
    'client_change_reviewed',
    'brief_version_created',
    'share_link_generated',
    'share_link_revoked',
    'scope_baseline_created',
    'scope_baseline_approved',
    'scope_baseline_rejected',
    'scope_baseline_superseded',
    'scope_change_analyzed',
    'scope_proposal_reviewed',
    'specification_generated',
    'specification_updated',
    'document_uploaded',
    'document_deleted',
    'integration_connected',
    'integration_synced',
    'integration_revoked',
  ]),
  entityId: z.string().min(1).optional(),
  metadata: z.record(z.union([z.string(), z.number(), z.boolean()])),
  createdAt: z.string().min(1),
});

// ============================================================
// P2 Zod Schemas
// ============================================================

export const ScopeBaselineStatusSchema = z.enum([
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'superseded',
]);

export const ScopeBoundaryItemSchema: z.ZodType<ScopeBoundaryItem> = z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1).max(500),
  origin: z.literal('user'),
  createdAt: z.string().min(1),
});

export const ScopeBaselineSchema: z.ZodType<ScopeBaseline> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  sourceVersionId: z.string().min(1),
  sourceVersionNumber: z.number().int().positive(),
  name: z.string().trim().min(1).max(160),
  status: ScopeBaselineStatusSchema,
  createdBy: z.string().min(1),
  createdByName: z.string().min(1),
  approvedAt: z.string().min(1).optional(),
  approvedBy: z.string().min(1).optional(),
  rejectionReason: z.string().min(1).optional(),
  supersededAt: z.string().min(1).optional(),
  supersededByBaselineId: z.string().min(1).optional(),
  approvedRequirements: z.array(RequirementSchema),
  unclearRequirements: z.array(RequirementSchema),
  unresolvedDecisions: z.array(MissingDecisionSchema),
  scopeInclusions: z.array(ScopeBoundaryItemSchema),
  scopeExclusions: z.array(ScopeBoundaryItemSchema),
  createdAt: z.string().min(1),
});

export const ImpactRatingSchema = z.enum(['low', 'medium', 'high', 'unknown']);

export const ImpactDimensionSchema = z.enum([
  'functional',
  'technical',
  'dependencies',
  'integrations',
  'security',
  'data_storage',
  'infrastructure',
  'testing',
  'deliverables',
  'timeline',
  'budget',
]);

export const DimensionImpactSchema: z.ZodType<DimensionImpact> = z.object({
  dimension: ImpactDimensionSchema,
  rating: ImpactRatingSchema,
  explanation: z.string().min(1),
  explicitChanges: z.array(z.string().min(1)),
  derivedImplications: z.array(z.string().min(1)),
  suggestedConsiderations: z.array(z.string().min(1)),
  unresolvedDecisions: z.array(z.string().min(1)),
});

export const ScopeChangeImpactSchema: z.ZodType<ScopeChangeImpact> = z.object({
  id: z.string().min(1),
  proposalId: z.string().min(1),
  projectId: z.string().min(1),
  baselineId: z.string().min(1),
  overallRating: ImpactRatingSchema,
  dimensions: z.array(DimensionImpactSchema),
  affectedRequirementIds: z.array(z.string().min(1)),
  derivedTechnicalImplications: z.array(z.string().min(1)),
  suggestedConsiderations: z.array(z.string().min(1)),
  unresolvedDecisions: z.array(z.string().min(1)),
  createdAt: z.string().min(1),
});

export const ScopeChangeClassificationSchema = z.enum([
  'added',
  'modified',
  'removed',
  'unchanged',
  'potential_conflict',
  'uncertain',
]);

export const ScopeProposalReviewStatusSchema = z.enum([
  'pending',
  'approved',
  'rejected',
  'needs_clarification',
]);

export const ScopeChangeSourceTypeSchema = z.enum([
  'client_message',
  'client_portal',
  'owner_addition',
  'brief_update',
  'requirement_proposal',
]);

export const ScopeChangeProposalSchema: z.ZodType<ScopeChangeProposal> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  baselineId: z.string().min(1),
  sourceType: ScopeChangeSourceTypeSchema,
  sourceId: z.string().min(1).optional(),
  sourceLabel: z.string().min(1).optional(),
  classification: ScopeChangeClassificationSchema,
  relatedRequirementIds: z.array(z.string().min(1)),
  originalRequirement: RequirementSchema.optional(),
  proposedRequirement: RequirementSchema.optional(),
  evidenceQuote: z.string().nullable(),
  verificationStatus: VerificationStatusSchema,
  confidence: z.enum(['high', 'medium', 'low']),
  explanation: z.string().min(1),
  conflictFinding: ContradictionFindingSchema.optional(),
  reviewStatus: ScopeProposalReviewStatusSchema,
  reviewNote: z.string().min(1).optional(),
  reviewedBy: z.string().min(1).optional(),
  reviewedAt: z.string().min(1).optional(),
  impact: ScopeChangeImpactSchema.optional(),
  createdAt: z.string().min(1),
});

export const DependencyGraphNodeSchema: z.ZodType<DependencyGraphNode> = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(['requirement', 'missing_decision', 'inferred']),
  state: z.enum(['existing', 'new', 'modified', 'broken', 'affected', 'unresolved']),
  classification: ClassificationSchema.optional(),
  inferred: z.boolean(),
});

export const DependencyGraphEdgeSchema: z.ZodType<DependencyGraphEdge> = z.object({
  id: z.string().min(1),
  fromId: z.string().min(1),
  toId: z.string().min(1),
  relationship: z.enum(['depends_on', 'blocked_by', 'relates_to']),
  status: z.enum(['existing', 'new', 'broken', 'unresolved']),
  inferred: z.boolean(),
  note: z.string().min(1),
});

export const DependencyImpactSnapshotSchema: z.ZodType<DependencyImpactSnapshot> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  baselineId: z.string().min(1).optional(),
  nodes: z.array(DependencyGraphNodeSchema),
  edges: z.array(DependencyGraphEdgeSchema),
  affectedRequirementIds: z.array(z.string().min(1)),
  brokenDependencyIds: z.array(z.string().min(1)),
  unresolvedDependencyIds: z.array(z.string().min(1)),
  createdAt: z.string().min(1),
});

// ============================================================
// P3–P6 Zod Schemas
// ============================================================

export const SpecificationDocTypeSchema: z.ZodType<SpecificationDocType> = z.enum([
  'prd',
  'srs',
  'technical_spec',
  'frd',
  'user_stories',
  'acceptance_criteria',
  'use_cases',
  'fnfr',
  'scope_statement',
  'sow',
  'roadmap',
  'qa_plan',
]);

export const SpecificationSectionSchema: z.ZodType<SpecificationSection> = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  number: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  body: z.string(),
  factTag: z.enum([
    'client_confirmed',
    'approved_requirement',
    'derived_recommendation',
    'ai_suggestion',
    'unresolved_decision',
    'not_specified',
  ]),
  requirementRefs: z.array(z.string().min(1)),
  evidenceQuotes: z.array(z.string()),
  isOptional: z.boolean(),
  aiSuggestionNote: z.string().optional(),
  suggestionStatus: z.enum(['pending', 'accepted', 'rejected']).optional(),
});

export const UserStoryItemSchema: z.ZodType<UserStoryItem> = z.object({
  id: z.string().min(1),
  storyId: z.string().min(1),
  role: z.string().min(1),
  goal: z.string().min(1),
  benefit: z.string().min(1),
  statement: z.string().min(1),
  acceptanceCriteria: z.array(
    z.object({
      id: z.string().min(1),
      given: z.string().min(1),
      when: z.string().min(1),
      then: z.string().min(1),
      isProposed: z.boolean(),
    }),
  ),
  dependencies: z.array(z.string()),
  priority: QuestionPrioritySchema,
  sourceRequirementIds: z.array(z.string()),
  evidenceQuotes: z.array(z.string()),
  approvalStatus: ApprovalStatusSchema,
});

export const SpecificationDocumentSchema: z.ZodType<SpecificationDocument> = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  baselineId: z.string().min(1).optional(),
  sourceVersionNumber: z.number().int().positive().optional(),
  docType: SpecificationDocTypeSchema,
  title: z.string().trim().min(1).max(200),
  versionNumber: z.number().int().positive(),
  status: z.enum(['draft', 'approved']),
  sections: z.array(SpecificationSectionSchema),
  userStories: z.array(UserStoryItemSchema),
  missingInfoWarnings: z.array(z.string()),
  clarificationQuestions: z.array(ClientQuestionSchema),
  revisions: z.array(
    z.object({
      versionNumber: z.number().int().positive(),
      summary: z.string().min(1),
      sections: z.array(SpecificationSectionSchema),
      userStories: z.array(UserStoryItemSchema),
      createdBy: z.string().min(1),
      createdAt: z.string().min(1),
    }),
  ),
  createdBy: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const SupportedDocumentFormatSchema: z.ZodType<SupportedDocumentFormat> = z.enum([
  'pdf',
  'docx',
  'txt',
  'markdown',
  'eml',
  'csv',
]);

export const DocumentSegmentSchema: z.ZodType<DocumentSegment> = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  pageNumber: z.number().int().positive().optional(),
  heading: z.string().min(1).optional(),
  text: z.string(),
  extractionSource: z.enum(['native', 'ocr']).optional(),
  ocrConfidence: z.number().min(0).max(100).nullable().optional(),
  needsOcr: z.boolean().optional(),
});

export const DocumentExtractionMetadataSchema: z.ZodType<DocumentExtractionMetadata> = z.object({
  method: z.enum(['native', 'ocr', 'hybrid']),
  ocrConfidence: z.number().min(0).max(100).nullable(),
  pagesRequiringOcr: z.array(z.number().int().positive()),
  lowConfidencePages: z.array(z.number().int().positive()),
  warnings: z.array(z.string()),
  sufficientForAnalysis: z.boolean(),
  ocrProviderId: z.string().min(1).optional(),
});

export const IntegrationProviderSchema = z.enum(['github', 'jira', 'linear', 'slack']);

export const DemoPersonaSchema = z.enum(['freelancer', 'agency', 'client']);

export const AnswerSheetQuestionSchema: z.ZodType<AnswerSheetQuestion> = z.object({
  id: z.string().trim().min(1).max(32),
  question: z.string().trim().min(1).max(600),
  context: z.string().trim().max(600).optional(),
  relatedRequirementIds: z.array(z.string().trim().min(1).max(64)).max(20),
  priority: QuestionPrioritySchema.optional(),
  optional: z.boolean().optional(),
});

export const AnswerSheetPayloadSchema: z.ZodType<AnswerSheetPayload> = z.object({
  v: z.literal(1),
  projectType: ProjectTypeSchema,
  title: z.string().trim().min(1).max(160).optional(),
  questions: z.array(AnswerSheetQuestionSchema).min(1).max(25),
});
