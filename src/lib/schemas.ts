import { z } from 'zod';
import type {
  AnalysisObservability,
  AnalysisResult,
  AnalyzeRequest,
  ClientQuestion,
  ExtractedEntity,
  MissingDecision,
  ProjectBrief,
  ReplyMergeProposal,
  Requirement,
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

export const AnalysisResultSchema: z.ZodType<AnalysisResult> = z.object({
  status: z.literal('success').optional(),
  originalText: z.string(),
  projectType: ProjectTypeSchema,
  mode: AnalysisModeSchema,
  reviewLevel: ReviewLevelSchema,
  requirements: z.array(RequirementSchema),
  missingDecisions: z.array(MissingDecisionSchema),
  extractedEntities: z.array(ExtractedEntitySchema),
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
