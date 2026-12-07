import { buildBriefFromAnalysis } from '../src/lib/briefBuilder';
import { AnalysisResultSchema, ProjectTypeSchema } from '../src/lib/schemas';
import type { AnalysisResult, ProjectType, Requirement } from '../src/lib/types';
import { deduplicateMissingDecisions, deduplicateRequirements } from './deduplicate';
import { extractDeterministicSignals, extractExplicitDetails } from './extractors';
import { detectMissingDecisionsWithTemplates } from './missingDecisions';
import { generateClientQuestions } from './questions';
import { verifyRequirementsQuotes, type CandidateRequirement } from './quoteVerifier';
import { detectVagueTerms } from './vagueTerms';

function extractExplicitResponsibilityClauses(text: string): CandidateRequirement[] {
  const results: CandidateRequirement[] = [];
  const pattern =
    /\b(?:client|our team|we(?:'ll|’ll)?)\s+(?:will\s+)?(?:provide|provides|supply|supplies)\s+(?:all\s+)?(?:the\s+)?(?:website\s+)?(?:content|copy|text|assets|photos|images)[^.!?\n]*/gi;

  let idx = 1;
  for (const match of text.matchAll(pattern)) {
    const quote = match[0].trim();
    const start = match.index ?? 0;
    results.push({
      id: `resp-${idx++}`,
      category: 'responsibility',
      classification: 'Confirmed',
      label: `Content/asset responsibility stated: ${quote}`,
      sourceQuote: quote,
      explanation: 'Explicitly assigns content or asset supply responsibility.',
      verificationStatus: 'unverified',
      sourceSpan: { start, end: start + quote.length },
    });
  }

  return results;
}

/**
 * Main deterministic rules-engine entry point (no LLM or external API calls).
 */
export function analyzeRequest(
  originalText: string,
  projectType: ProjectType = 'other',
): AnalysisResult {
  // 1. Validate inputs
  if (typeof originalText !== 'string') {
    throw new Error('Request text must be a string.');
  }
  const typeCheck = ProjectTypeSchema.safeParse(projectType);
  if (!typeCheck.success) {
    throw new Error(`Invalid project type: ${String(projectType)}`);
  }
  const validatedType = typeCheck.data;

  // 2. Preserve original text verbatim while handling empty/whitespace-only inputs safely
  const warnings: string[] = [];
  if (!originalText.trim()) {
    warnings.push('Input request text is empty; all project decisions remain To be confirmed.');
  }

  // 3. Detect vague terms
  const vagueMatches = detectVagueTerms(originalText);

  // 4. Extract explicit details
  const extractedEntities = extractExplicitDetails(originalText);
  const entitySignals = extractDeterministicSignals(originalText);
  const responsibilitySignals = extractExplicitResponsibilityClauses(originalText);

  // 5. Generate candidate requirements
  const vagueCandidates: CandidateRequirement[] = vagueMatches.map((match, idx) => ({
    id: `vague-${idx + 1}`,
    category: match.category,
    classification: 'Unclear',
    label: `Ambiguous ${match.category} term: "${match.term}"`,
    sourceQuote: match.occurrences[0]?.quote ?? match.term,
    explanation: match.explanation,
    suggestedClarification: match.suggestedClarification,
    verificationStatus: 'unverified',
    sourceOccurrences: match.occurrences,
  }));

  const candidates: CandidateRequirement[] = [
    ...entitySignals,
    ...responsibilitySignals,
    ...vagueCandidates,
  ];

  // 6. Verify source quotes
  const { verified, summary: verification } = verifyRequirementsQuotes(originalText, candidates);

  // 7 & 8. Apply project-type checklists & identify unanswered decisions
  const missingRecords = detectMissingDecisionsWithTemplates(
    originalText,
    validatedType,
    extractedEntities,
  );

  // 9. Deduplicate requirements and missing decisions
  const requirements: Requirement[] = deduplicateRequirements(verified);
  const missingDecisions = deduplicateMissingDecisions(missingRecords.map((r) => r.decision));
  const missingRecordMap = new Map(missingRecords.map((r) => [r.decision.id, r]));
  const dedupedMissingRecords = missingDecisions
    .map((decision) => missingRecordMap.get(decision.id))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  // 10. Generate prioritized client questions
  const questions = generateClientQuestions(requirements, dedupedMissingRecords);

  // 11. Build structured brief & final AnalysisResult
  const brief = buildBriefFromAnalysis(validatedType, requirements, missingDecisions);

  const result: AnalysisResult = {
    originalText,
    projectType: validatedType,
    mode: 'rules-only',
    reviewLevel: 'rules_only',
    requirements,
    missingDecisions,
    extractedEntities,
    questions,
    brief,
    verification,
    warnings,
    analyzedAt: new Date().toISOString(),
  };

  return AnalysisResultSchema.parse(result);
}

/** Compatibility alias for Phase 0 references. */
export function analyzeWithRules(text: string, projectType: ProjectType = 'other'): AnalysisResult {
  return analyzeRequest(text, projectType);
}
