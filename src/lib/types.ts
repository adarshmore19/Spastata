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

export interface AnalysisResult {
  status?: 'success';
  originalText: string;
  projectType: ProjectType;
  mode: AnalysisMode;
  reviewLevel: ReviewLevel;
  requirements: Requirement[];
  missingDecisions: MissingDecision[];
  extractedEntities: ExtractedEntity[];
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
  status: ReplyProposalStatus;
}
