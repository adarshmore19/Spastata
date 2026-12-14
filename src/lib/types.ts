export type ProjectType = 'website' | 'app' | 'design' | 'content' | 'other';

export type Classification = 'Confirmed' | 'Unclear' | 'Missing';

export type VerificationStatus = 'verified' | 'unverified' | 'rejected';

export type QuestionPriority = 'high' | 'medium' | 'low';

export type AnalysisMode = 'ai-assisted' | 'rules-only';

export type ReviewLevel = 'full' | 'rules_only';

export type ExtractionType =
  'number' | 'quantity' | 'date' | 'currency' | 'duration' | 'technology';

export type QuoteMatchType = 'exact' | 'whitespace_normalized' | 'case_insensitive' | 'none';

export interface SourceSpan {
  start: number;
  end: number;
}

export interface SourceOccurrence {
  quote: string;
  start: number;
  end: number;
}

export interface ExtractedEntity {
  id: string;
  type: ExtractionType;
  subtype?: string;
  value: string | number;
  unit?: string;
  sourceQuote: string;
  startIndex: number;
  endIndex: number;
  interpretationStatus: 'explicit' | 'uncertain';
  interpretationNote?: string;
}

export interface QuoteVerificationResult {
  valid: boolean;
  normalizedMatch: boolean;
  matchType: QuoteMatchType;
  startIndex: number | null;
  endIndex: number | null;
  matchedQuote: string | null;
  reason: string;
}

export interface VerificationSummary {
  totalChecked: number;
  verifiedCount: number;
  demotedCount: number;
  discardedCount: number;
  allConfirmedVerified: boolean;
}

export type DetectionOrigin = 'Rules' | 'AI' | 'User';

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export type DependencyRelationship = 'depends_on' | 'blocked_by' | 'relates_to';

export interface RequirementDependency {
  targetId?: string;
  targetLabel: string;
  relationship: DependencyRelationship;
  note: string;
  satisfied: boolean;
}

export interface ModificationHistoryEntry {
  timestamp: string;
  actor: DetectionOrigin;
  action: string;
  field?: string;
  previousValue?: string;
  newValue?: string;
  note?: string;
}

export type RequirementOriginalSource = 'initial_request' | 'client_reply' | 'user_edit';

export type RequirementConfirmationState =
  | 'initially_confirmed'
  | 'confirmed_in_reply'
  | 'modified_in_reply'
  | 'still_unresolved'
  | 'rejected';

export interface AnalysisTrustSummary {
  totalFindings: number;
  totalRequirementsExtracted?: number;
  aiProposedCount: number;
  aiProposalsVerifiedCount?: number;
  aiProposalsDemotedCount?: number;
  aiProposalsRejectedCount?: number;
  ruleGeneratedCount: number;
  userEditedCount: number;
  verifiedEvidenceCount: number;
  evidenceVerificationNumerator?: number;
  evidenceVerificationDenominator?: number;
  evidenceVerificationRate?: number | null;
  rejectedOrDowngradedCount: number;
  unresolvedConflictsCount: number;
  rulesOnlyFallback?: boolean;
}

/**
 * A single extracted or flagged requirement/statement from a client request.
 * Confirmed items must carry a verbatim sourceQuote from the request text.
 * Missing items must never carry fabricated sourceQuotes (sourceQuote must be null).
 */
export interface Requirement {
  id: string;
  category: string;
  classification: Classification;
  label: string;
  sourceQuote: string | null;
  explanation: string;
  suggestedClarification?: string;
  verificationStatus: VerificationStatus;
  sourceSpan?: SourceSpan;
  sourceOccurrences?: SourceOccurrence[];
  sourceDocumentId?: string;
  origin?: DetectionOrigin;
  originalSource?: RequirementOriginalSource;
  confirmationState?: RequirementConfirmationState;
  confirmedAt?: string;
  confirmedInRound?: number;
  priority?: QuestionPriority;
  approvalStatus?: ApprovalStatus;
  dependencies?: RequirementDependency[];
  createdAt?: string;
  modificationHistory?: ModificationHistoryEntry[];
}

/**
 * An important project decision not settled by the client's request.
 * Never carries a source quote.
 */
export interface MissingDecision {
  id: string;
  category: string;
  classification: 'Missing';
  label: string;
  sourceQuote: null;
  explanation: string;
  priority: QuestionPriority;
}

/**
 * A prioritized question to send back to the client to resolve Unclear or Missing items.
 */
export interface ClientQuestion {
  id: string;
  question: string;
  priority: QuestionPriority;
  explanation: string;
  relatedItemId?: string;
}

/**
 * Evidence-backed project brief constructed strictly from verified Confirmed items.
 * Unconfirmed fields must remain "To be confirmed." rather than invented.
 */
export interface ProjectBrief {
  projectType: ProjectType;
  summary: string;
  objectives: string[];
  deliverables: string[];
  constraints: string[];
  timeline: string;
  responsibilities: string[];
  confirmedItems: Requirement[];
  unclearItems: Requirement[];
  missingDecisions: MissingDecision[];
}

export interface DeliverableItem {
  id: string;
  title: string;
  completed: boolean;
  source: 'confirmed' | 'pending' | 'custom';
  relatedItemId?: string;
}

export interface AnalysisObservability {
  provider: string;
  model: string;
  aiAttempted: boolean;
  aiSucceeded: boolean;
  fallbackUsed: boolean;
  schemaValidationStatus: 'passed' | 'retried_passed' | 'failed' | 'skipped';
  durationMs: number;
}

export type ConflictCategory =
  | 'direct_contradiction'
  | 'numeric_conflict'
  | 'mutually_exclusive'
  | 'timeline_inconsistency'
  | 'budget_scope_tension'
  | 'technical_conflict'
  | 'conditional_conflict';

export type ConflictSeverity = 'critical' | 'high' | 'medium' | 'low';

export type ConflictOrigin = 'rules' | 'ai';

export type ConflictResolutionStatus = 'unresolved' | 'resolved' | 'not_a_conflict';

export interface ConflictDecisionEntry {
  status: ConflictResolutionStatus;
  note: string;
  decidedBy: 'User';
  decidedAt: string;
}

export interface ContradictionFinding {
  id: string;
  category: ConflictCategory;
  isPotentialRisk?: boolean;
  severity: ConflictSeverity;
  firstStatement: string;
  secondStatement: string;
  firstQuote: string;
  secondQuote: string;
  firstSpan?: SourceSpan;
  secondSpan?: SourceSpan;
  explanation: string;
  recommendedQuestion: string;
  origin: ConflictOrigin;
  verificationStatus: VerificationStatus;
  resolutionStatus: ConflictResolutionStatus;
  decisionNote?: string;
  decisionHistory: ConflictDecisionEntry[];
}

export interface AnalysisResult {
  status?: 'success';
  originalText: string;
  projectType: ProjectType;
  mode: AnalysisMode;
  reviewLevel: ReviewLevel;
  requirements: Requirement[];
  missingDecisions: MissingDecision[];
  extractedEntities: ExtractedEntity[];
  conflicts?: ContradictionFinding[];
  trustSummary?: AnalysisTrustSummary;
  questions: ClientQuestion[];
  brief: ProjectBrief;
  verification: VerificationSummary;
  observability?: AnalysisObservability;
  warnings: string[];
  analyzedAt: string;
}

export interface AnalyzeRequest {
  text: string;
  projectType?: ProjectType;
}

export type ReplyProposalKind = 'new' | 'contradiction' | 'resolution';

export type ReplyProposalStatus = 'pending' | 'approved' | 'rejected';

export interface ReplyMergeProposal {
  id: string;
  kind: ReplyProposalKind;
  proposedRequirement: Requirement;
  existingRequirement?: Requirement;
  resolvesMissingIds: string[];
  contradictionNote?: string;
  sourceQuestionId?: string;
  sourceQuestionText?: string;
  status: ReplyProposalStatus;
}

// ============================================================
// P1: Collaboration, Persistent Workspaces & Version History
// ============================================================

export type ProjectStatus = 'draft' | 'active' | 'completed' | 'archived';

export type WorkspaceMemberRole = 'owner' | 'editor' | 'viewer';

export type DemoPersona = 'freelancer' | 'agency' | 'client';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  isDemo?: boolean;
  demoPersona?: DemoPersona;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMember {
  projectId: string;
  userId: string;
  role: WorkspaceMemberRole;
  joinedAt: string;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  projectType: ProjectType;
  clientName?: string;
  status: ProjectStatus;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedAnalysis {
  id: string;
  projectId: string;
  createdBy: string;
  title: string;
  originalText: string;
  projectType: ProjectType;
  mode: AnalysisMode;
  reviewLevel: ReviewLevel;
  result: AnalysisResult;
  editableBrief: ProjectBrief;
  createdAt: string;
  updatedAt: string;
}

export type BriefVersionStatus = 'draft' | 'approved' | 'superseded';

export interface BriefVersion {
  id: string;
  projectId: string;
  analysisId?: string;
  parentVersionId?: string;
  versionNumber: number;
  authorId: string;
  authorName: string;
  description: string;
  changeSummary: string;
  approvalStatus: BriefVersionStatus;
  briefSnapshot: ProjectBrief;
  requirementSnapshot: Requirement[];
  missingSnapshot: MissingDecision[];
  conflictSnapshot: ContradictionFinding[];
  createdAt: string;
}

export interface RequirementModificationDiff {
  requirementId: string;
  before: Requirement;
  after: Requirement;
  changedFields: Array<'label' | 'classification' | 'priority' | 'approvalStatus' | 'sourceQuote'>;
}

export interface BriefVersionDiff {
  fromVersionNumber: number;
  toVersionNumber: number;
  addedRequirements: Requirement[];
  removedRequirements: Requirement[];
  modifiedRequirements: RequirementModificationDiff[];
  changedPriorities: Array<{
    requirementId: string;
    label: string;
    from: QuestionPriority;
    to: QuestionPriority;
  }>;
  changedApprovalStates: Array<{
    requirementId: string;
    label: string;
    from: ApprovalStatus;
    to: ApprovalStatus;
  }>;
  newUnresolvedDecisions: MissingDecision[];
  resolvedDecisions: MissingDecision[];
  resolvedContradictions: ContradictionFinding[];
  newContradictions: ContradictionFinding[];
}

export interface SharePermissions {
  readOnly: boolean;
  answerQuestions: boolean;
  approveRequirements: boolean;
}

export interface ShareLink {
  id: string;
  projectId: string;
  analysisId?: string;
  createdBy: string;
  label: string;
  tokenHash: string;
  permissions: SharePermissions;
  expiresAt: string;
  revokedAt?: string;
  lastAccessedAt?: string;
  createdAt: string;
}

export interface ClientQuestionAnswer {
  questionId: string;
  questionText: string;
  answer: string;
}

export interface ClientRequirementDecisionInput {
  requirementId: string;
  decision: 'approved' | 'rejected' | 'suggested_edit';
  note?: string;
}

export interface ClientChangeProposal {
  id: string;
  kind: 'answer_requirement' | 'new_requirement' | 'contradiction' | 'client_decision';
  targetRequirementId?: string;
  summary: string;
  proposedRequirement?: Requirement;
  existingRequirement?: Requirement;
  resolvesMissingIds: string[];
  contradictionNote?: string;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  reviewNote?: string;
  reviewedAt?: string;
}

export type ClientSubmissionStatus = 'pending_review' | 'partially_reviewed' | 'completed';

export interface ClientSubmission {
  id: string;
  projectId: string;
  analysisId?: string;
  shareLinkId?: string;
  responderName: string;
  answers: ClientQuestionAnswer[];
  additionalNotes: string;
  requirementDecisions: ClientRequirementDecisionInput[];
  proposals: ClientChangeProposal[];
  status: ClientSubmissionStatus;
  createdAt: string;
  reviewedAt?: string;
}

/**
 * Scrubbed, client-safe projection exposed on GET /api/portal?token=...
 * Never includes private developer notes, AI prompts, internal risk warnings, or activity logs.
 */
export interface ClientPortalView {
  projectId: string;
  projectName: string;
  projectDescription: string;
  projectType: ProjectType;
  permissions: SharePermissions;
  expiresAt: string;
  briefSummary: string;
  confirmedRequirements: Array<{
    id: string;
    category: string;
    label: string;
    sourceQuote: string;
    approvalStatus?: ApprovalStatus;
  }>;
  unresolvedDecisions: Array<{
    id: string;
    category: string;
    label: string;
  }>;
  questions: Array<{
    id: string;
    question: string;
    priority: QuestionPriority;
  }>;
  previousSubmissionsCount: number;
}

export interface ApprovalAuditRecord {
  id: string;
  projectId: string;
  analysisId?: string;
  clientResponseId?: string;
  targetType:
    | 'requirement'
    | 'reply_proposal'
    | 'contradiction'
    | 'brief_version'
    | 'scope_baseline'
    | 'scope_proposal';
  targetId: string;
  decision: 'approved' | 'rejected' | 'not_a_conflict' | 'needs_clarification';
  note?: string;
  decidedBy?: string;
  decidedAt: string;
}

export type ActivityEventType =
  | 'project_created'
  | 'project_updated'
  | 'project_duplicated'
  | 'project_archived'
  | 'analysis_completed'
  | 'analysis_deleted'
  | 'requirement_added'
  | 'requirement_edited'
  | 'requirement_approved'
  | 'requirement_rejected'
  | 'conflict_resolved'
  | 'client_question_submitted'
  | 'client_response_received'
  | 'client_change_reviewed'
  | 'brief_version_created'
  | 'share_link_generated'
  | 'share_link_revoked'
  | 'scope_baseline_created'
  | 'scope_baseline_approved'
  | 'scope_baseline_rejected'
  | 'scope_baseline_superseded'
  | 'scope_change_analyzed'
  | 'scope_proposal_reviewed'
  | 'specification_generated'
  | 'specification_updated'
  | 'document_uploaded'
  | 'document_deleted'
  | 'integration_connected'
  | 'integration_synced'
  | 'integration_revoked';

export interface ActivityEvent {
  id: string;
  projectId: string;
  actor: string;
  actorId?: string;
  eventType: ActivityEventType;
  entityId?: string;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

// ============================================================
// P2: Scope Intelligence Engine
// ============================================================

export type ScopeBaselineStatus =
  'draft' | 'pending_approval' | 'approved' | 'rejected' | 'superseded';

export interface ScopeBoundaryItem {
  id: string;
  text: string;
  origin: 'user';
  createdAt: string;
}

export interface ScopeBaseline {
  id: string;
  projectId: string;
  sourceVersionId: string;
  sourceVersionNumber: number;
  name: string;
  status: ScopeBaselineStatus;
  createdBy: string;
  createdByName: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectionReason?: string;
  supersededAt?: string;
  supersededByBaselineId?: string;
  approvedRequirements: Requirement[];
  unclearRequirements: Requirement[];
  unresolvedDecisions: MissingDecision[];
  scopeInclusions: ScopeBoundaryItem[];
  scopeExclusions: ScopeBoundaryItem[];
  createdAt: string;
}

export type ScopeChangeClassification =
  'added' | 'modified' | 'removed' | 'unchanged' | 'potential_conflict' | 'uncertain';

export type ScopeProposalReviewStatus = 'pending' | 'approved' | 'rejected' | 'needs_clarification';

export type ScopeChangeSourceType =
  'client_message' | 'client_portal' | 'owner_addition' | 'brief_update' | 'requirement_proposal';

export type ImpactRating = 'low' | 'medium' | 'high' | 'unknown';

export type ImpactDimension =
  | 'functional'
  | 'technical'
  | 'dependencies'
  | 'integrations'
  | 'security'
  | 'data_storage'
  | 'infrastructure'
  | 'testing'
  | 'deliverables'
  | 'timeline'
  | 'budget';

export interface DimensionImpact {
  dimension: ImpactDimension;
  rating: ImpactRating;
  explanation: string;
  explicitChanges: string[];
  derivedImplications: string[];
  suggestedConsiderations: string[];
  unresolvedDecisions: string[];
}

export interface ScopeChangeImpact {
  id: string;
  proposalId: string;
  projectId: string;
  baselineId: string;
  overallRating: ImpactRating;
  dimensions: DimensionImpact[];
  affectedRequirementIds: string[];
  derivedTechnicalImplications: string[];
  suggestedConsiderations: string[];
  unresolvedDecisions: string[];
  createdAt: string;
}

export interface ScopeChangeProposal {
  id: string;
  projectId: string;
  baselineId: string;
  sourceType: ScopeChangeSourceType;
  sourceId?: string;
  sourceLabel?: string;
  classification: ScopeChangeClassification;
  relatedRequirementIds: string[];
  originalRequirement?: Requirement;
  proposedRequirement?: Requirement;
  evidenceQuote: string | null;
  verificationStatus: VerificationStatus;
  confidence: 'high' | 'medium' | 'low';
  explanation: string;
  conflictFinding?: ContradictionFinding;
  reviewStatus: ScopeProposalReviewStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  impact?: ScopeChangeImpact;
  createdAt: string;
}

export type DependencyNodeState =
  'existing' | 'new' | 'modified' | 'broken' | 'affected' | 'unresolved';

export interface DependencyGraphNode {
  id: string;
  label: string;
  kind: 'requirement' | 'missing_decision' | 'inferred';
  state: DependencyNodeState;
  classification?: Classification;
  inferred: boolean;
}

export interface DependencyGraphEdge {
  id: string;
  fromId: string;
  toId: string;
  relationship: DependencyRelationship;
  status: 'existing' | 'new' | 'broken' | 'unresolved';
  inferred: boolean;
  note: string;
}

export interface DependencyImpactSnapshot {
  id: string;
  projectId: string;
  baselineId?: string;
  nodes: DependencyGraphNode[];
  edges: DependencyGraphEdge[];
  affectedRequirementIds: string[];
  brokenDependencyIds: string[];
  unresolvedDependencyIds: string[];
  createdAt: string;
}

export interface ScopeDriftBreakdown {
  category: string;
  added: number;
  modified: number;
  removed: number;
  potentialConflict: number;
  uncertain: number;
}

export interface ScopeDriftReport {
  projectId: string;
  baselineId: string;
  baselineName: string;
  originalSummary: string;
  proposedSummary: string;
  counts: {
    approvedBaselineCount: number;
    added: number;
    modified: number;
    removed: number;
    unchanged: number;
    potentialConflict: number;
    uncertain: number;
    unresolvedProposals: number;
    newDependencies: number;
    priorityChanges: number;
    inclusionExclusionChanges: number;
  };
  categoryBreakdown: ScopeDriftBreakdown[];
  severityBreakdown: {
    high: number;
    medium: number;
    low: number;
    unknown: number;
  };
  addedRequirements: ScopeChangeProposal[];
  modifiedRequirements: ScopeChangeProposal[];
  removedRequirements: ScopeChangeProposal[];
  unresolvedChanges: ScopeChangeProposal[];
  potentialConflicts: ScopeChangeProposal[];
  majorScopeDifferences: string[];
  methodologyNote: string;
}

export interface ScopeIntelligenceReport {
  project: Project;
  activeBaseline: ScopeBaseline | null;
  drift: ScopeDriftReport | null;
  proposals: ScopeChangeProposal[];
  dependencySnapshot: DependencyImpactSnapshot | null;
  approvalHistory: ApprovalAuditRecord[];
  recommendedActions: string[];
  generatedAt: string;
}

// ============================================================
// P3: Specification Studio
// ============================================================

export type SpecificationDocType =
  | 'prd'
  | 'srs'
  | 'technical_spec'
  | 'frd'
  | 'user_stories'
  | 'acceptance_criteria'
  | 'use_cases'
  | 'fnfr'
  | 'scope_statement'
  | 'sow'
  | 'roadmap'
  | 'qa_plan';

export type SpecFactTag =
  | 'client_confirmed'
  | 'approved_requirement'
  | 'derived_recommendation'
  | 'ai_suggestion'
  | 'unresolved_decision'
  | 'not_specified';

export interface SpecificationSection {
  id: string;
  order: number;
  number: string;
  title: string;
  body: string;
  factTag: SpecFactTag;
  requirementRefs: string[];
  evidenceQuotes: string[];
  isOptional: boolean;
  aiSuggestionNote?: string;
  suggestionStatus?: 'pending' | 'accepted' | 'rejected';
}

export interface AcceptanceCriterionGwt {
  id: string;
  given: string;
  when: string;
  then: string;
  isProposed: boolean;
}

export interface UserStoryItem {
  id: string;
  storyId: string;
  role: string;
  goal: string;
  benefit: string;
  statement: string;
  acceptanceCriteria: AcceptanceCriterionGwt[];
  dependencies: string[];
  priority: QuestionPriority;
  sourceRequirementIds: string[];
  evidenceQuotes: string[];
  approvalStatus: ApprovalStatus;
}

export interface SpecificationRevision {
  versionNumber: number;
  summary: string;
  sections: SpecificationSection[];
  userStories: UserStoryItem[];
  createdBy: string;
  createdAt: string;
}

export interface SpecificationDocument {
  id: string;
  projectId: string;
  baselineId?: string;
  sourceVersionNumber?: number;
  docType: SpecificationDocType;
  title: string;
  versionNumber: number;
  status: 'draft' | 'approved';
  sections: SpecificationSection[];
  userStories: UserStoryItem[];
  missingInfoWarnings: string[];
  clarificationQuestions: ClientQuestion[];
  revisions: SpecificationRevision[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SpecificationRevisionDiff {
  fromVersion: number;
  toVersion: number;
  addedSections: string[];
  removedSections: string[];
  modifiedSections: Array<{ title: string; beforeBody: string; afterBody: string }>;
  addedStories: string[];
  removedStories: string[];
}

// ============================================================
// P4: Document Intelligence
// ============================================================

export type SupportedDocumentFormat = 'pdf' | 'docx' | 'txt' | 'markdown' | 'eml' | 'csv';

export type DocumentExtractionMethod = 'native' | 'ocr' | 'hybrid';

export type PdfExtractionStage =
  | 'extracting_pdf_text'
  | 'scanned_pages_detected'
  | 'running_ocr'
  | 'ocr_completed'
  | 'partial_extraction_warning'
  | 'extraction_failed';

export interface DocumentExtractionMetadata {
  method: DocumentExtractionMethod;
  ocrConfidence: number | null;
  pagesRequiringOcr: number[];
  lowConfidencePages: number[];
  warnings: string[];
  sufficientForAnalysis: boolean;
  ocrProviderId?: string;
}

export interface DocumentSegment {
  id: string;
  index: number;
  pageNumber?: number;
  heading?: string;
  text: string;
  extractionSource?: 'native' | 'ocr';
  ocrConfidence?: number | null;
  needsOcr?: boolean;
}

export interface EmailMetadata {
  from?: string;
  to?: string;
  subject?: string;
  date?: string;
  messageId?: string;
  inReplyTo?: string;
}

export interface DocumentVersionSnapshot {
  versionNumber: number;
  fileName: string;
  fileHash: string;
  extractedText: string;
  segments: DocumentSegment[];
  pageCount?: number;
  headingCount?: number;
  emailMeta?: EmailMetadata;
  extractionMetadata?: DocumentExtractionMetadata;
  uploadedBy: string;
  uploadedAt: string;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  storageMode: 'ephemeral' | 'persistent';
  fileName: string;
  sanitizedFileName: string;
  format: SupportedDocumentFormat;
  mimeType: string;
  sizeBytes: number;
  currentVersion: number;
  versions: DocumentVersionSnapshot[];
  analysisSummary?: AnalysisResult;
  requirementIds: string[];
  contradictionsCount: number;
  signedAccessNote?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrossDocumentFinding {
  id: string;
  kind: 'shared' | 'conflict' | 'new' | 'changed' | 'missing' | 'outdated';
  summary: string;
  documentIds: string[];
  documentNames: string[];
  relatedRequirementIds: string[];
  evidenceQuotes: string[];
  preservesApprovedBaseline: boolean;
}

export interface DocumentVersionComparison {
  documentId: string;
  fromVersion: number;
  toVersion: number;
  addedSections: string[];
  removedSections: string[];
  modifiedStatements: Array<{ before: string; after: string }>;
  changedQuantities: string[];
  changedDeadlines: string[];
  changedTechnical: string[];
  newConstraints: string[];
  linkedRequirementIds: string[];
}

// ============================================================
// P5 & P6: Integrations, Search & Notifications
// ============================================================

export type IntegrationProvider = 'github' | 'jira' | 'linear' | 'slack';

export type IntegrationSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface SlackNotificationPrefs {
  clientResponses: boolean;
  pendingApprovals: boolean;
  approvedScopeChanges: boolean;
  briefVersions: boolean;
  projectUpdates: boolean;
}

export interface IntegrationConnection {
  id: string;
  projectId: string;
  provider: IntegrationProvider;
  status: 'connected' | 'disconnected' | 'error' | 'pending_setup';
  accountIdentity: string;
  permissionScope: string[];
  externalResourceId: string;
  externalResourceLabel?: string;
  syncStatus: IntegrationSyncStatus;
  lastSyncAt?: string;
  errorMessage?: string;
  notificationPrefs?: SlackNotificationPrefs;
  createdAt: string;
  updatedAt: string;
}

export interface ExternalIssueLink {
  id: string;
  projectId: string;
  integrationId: string;
  provider: IntegrationProvider;
  sourceStoryId?: string;
  requirementIds: string[];
  externalIssueKey: string;
  externalIssueUrl: string;
  title: string;
  status: string;
  priority?: QuestionPriority;
  syncedAt: string;
}

export type NotificationCategory =
  | 'client_response'
  | 'approval_request'
  | 'scope_change'
  | 'document_analysis'
  | 'integration_failure'
  | 'integration_sync';

export interface WorkspaceNotification {
  id: string;
  projectId?: string;
  category: NotificationCategory;
  title: string;
  message: string;
  read: boolean;
  dedupKey: string;
  createdAt: string;
}

export interface GlobalSearchResult {
  kind:
    | 'project'
    | 'requirement'
    | 'brief'
    | 'scope_proposal'
    | 'specification'
    | 'document'
    | 'activity';
  projectId: string;
  projectName: string;
  id: string;
  title: string;
  snippet: string;
  matchedField: string;
}

// ============================================================
// R3-2 & R3-3: Multi-Round Session History & URL Answer Sheet
// ============================================================

export interface ApprovedChangeRecord {
  proposalId: string;
  requirementId: string;
  label: string;
  kind: ReplyProposalKind;
  sourceQuote: string | null;
  sourceQuestionId?: string;
  approvedAt: string;
  replyRound: number;
}

export interface SessionBriefVersion {
  versionId: string;
  versionNumber: number;
  parentVersionId: string | null;
  timestamp: string;
  sourceReplyRound: number;
  approvedChanges: ApprovedChangeRecord[];
  requirementSnapshot: Requirement[];
  missingSnapshot: MissingDecision[];
  conflictSnapshot: ContradictionFinding[];
  briefSnapshot: ProjectBrief;
  changeSummary: string;
}

export interface AnswerSheetQuestion {
  id: string;
  question: string;
  context?: string;
  relatedRequirementIds: string[];
  priority?: QuestionPriority;
  optional?: boolean;
}

export interface AnswerSheetPayload {
  v: 1;
  projectType: ProjectType;
  title?: string;
  questions: AnswerSheetQuestion[];
}
