import { z } from 'zod';
import {
  ConflictCategorySchema,
  ConflictSeveritySchema,
  ProjectTypeSchema,
} from '../../lib/schemas';

/**
 * Strips HTML tags and control characters from untrusted model strings
 * while keeping standard readable text intact.
 */
export function sanitizeUntrustedText(value: string): string {
  return (
    value
      .replace(/<[^>]*>/g, '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const sanitizedString = (maxLen: number) =>
  z.string().transform(sanitizeUntrustedText).pipe(z.string().min(1).max(maxLen));

const optionalSanitizedString = (maxLen: number) =>
  z.preprocess((value) => {
    if (value === null || value === undefined) return undefined;
    if (typeof value === 'string') {
      const cleaned = sanitizeUntrustedText(value);
      return cleaned.length > 0 ? cleaned : undefined;
    }
    return value;
  }, z.string().min(1).max(maxLen).optional());

const optionalCategory = z.preprocess(
  (value) => (value === null || value === '' ? undefined : value),
  z
    .enum([
      'deliverable',
      'feature',
      'constraint',
      'timeline',
      'responsibility',
      'objective',
      'scope',
      'design',
      'performance',
      'functionality',
      'quality',
      'other',
    ])
    .optional(),
);

export const AIExtractedItemSchema = z.object({
  label: sanitizedString(240),
  // Keep quote raw (only trimmed) so exact substring verification against originalText remains faithful.
  quote: z.string().trim().min(1).max(500),
  candidateCategory: z.enum(['explicit', 'ambiguous']),
  category: optionalCategory,
  reason: sanitizedString(500),
  suggestedClarification: optionalSanitizedString(300),
});

export const AIConflictProposalSchema = z.object({
  category: ConflictCategorySchema,
  severity: ConflictSeveritySchema,
  firstStatement: sanitizedString(240),
  secondStatement: sanitizedString(240),
  firstQuote: z.string().trim().min(1).max(500),
  secondQuote: z.string().trim().min(1).max(500),
  explanation: sanitizedString(500),
  recommendedQuestion: sanitizedString(300),
});

export const AIExtractionOutputSchema = z.object({
  items: z.array(AIExtractedItemSchema).max(40),
  conflicts: z.array(AIConflictProposalSchema).max(20).optional(),
  context: z.object({
    projectType: ProjectTypeSchema.nullable(),
    summary: sanitizedString(500),
  }),
});

export type AIExtractedItem = z.infer<typeof AIExtractedItemSchema>;
export type AIConflictProposalItem = z.infer<typeof AIConflictProposalSchema>;
export type AIExtractionOutput = z.infer<typeof AIExtractionOutputSchema>;
