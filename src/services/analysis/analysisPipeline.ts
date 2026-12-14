import { buildBriefFromAnalysis } from '../../lib/briefBuilder';
import { AnalysisResultSchema } from '../../lib/schemas';
import type { AnalysisObservability, AnalysisResult, ProjectType } from '../../lib/types';
import { analyzeRequest } from '../../../rules/analyzer';
import {
  deduplicateConflicts,
  verifyAIContradictionProposals,
} from '../../../rules/contradictions';
import { detectMissingDecisionsWithTemplates } from '../../../rules/missingDecisions';
import { applyRequirementTraceability, buildTrustSummary } from '../../../rules/traceability';
import { generateClientQuestions } from '../../../rules/questions';
import type { AIService } from '../ai/AIService';
import { classifyAICandidates } from './classification';
import { mergeRequirements } from './mergeCandidates';

export interface AnalysisPipelineOptions {
  aiService?: AIService | null;
  providerName?: string;
  modelName?: string;
  signal?: AbortSignal;
}

/**
 * Runs deterministic Phase 2 analysis, optionally enriches with untrusted AI extraction
 * verified and classified by deterministic rules, and gracefully falls back to rules_only.
 */
export async function runAnalysisPipeline(
  originalText: string,
  projectType: ProjectType,
  options: AnalysisPipelineOptions = {},
): Promise<AnalysisResult> {
  const startedAt = Date.now();

  // Always run deterministic Phase 2 analysis as the authoritative baseline.
  const baseline = analyzeRequest(originalText, projectType);
  const providerName = options.providerName ?? 'none';
  const modelName = options.modelName ?? 'rules-only';

  if (!options.aiService || !originalText.trim()) {
    const observability: AnalysisObservability = {
      provider: providerName,
      model: modelName,
      aiAttempted: false,
      aiSucceeded: false,
      fallbackUsed: true,
      schemaValidationStatus: 'skipped',
      durationMs: Date.now() - startedAt,
    };

    const result: AnalysisResult = {
      ...baseline,
      status: 'success',
      reviewLevel: 'rules_only',
      observability,
      warnings: options.aiService
        ? baseline.warnings
        : [
            ...baseline.warnings,
            'AI extraction is not configured on the server; returned deterministic rules-only analysis.',
          ],
    };

    return AnalysisResultSchema.parse(result);
  }

  const aiOutcome = await options.aiService.extract(originalText, projectType, options.signal);

  if (!aiOutcome.ok) {
    const observability: AnalysisObservability = {
      provider: aiOutcome.provider,
      model: aiOutcome.model,
      aiAttempted: true,
      aiSucceeded: false,
      fallbackUsed: true,
      schemaValidationStatus: aiOutcome.schemaValidationStatus,
      durationMs: Date.now() - startedAt,
    };

    const fallbackWarning =
      aiOutcome.errorCode === 'AUTH_ERROR'
        ? 'AI provider credentials could not be verified on the server; returned rules-only analysis.'
        : 'AI extraction was unavailable; returned deterministic rules-only analysis.';

    const fallbackTrustSummary = buildTrustSummary(
      baseline.requirements,
      baseline.missingDecisions,
      baseline.conflicts ?? [],
      baseline.verification,
      { rulesOnlyFallback: true },
    );

    const result: AnalysisResult = {
      ...baseline,
      status: 'success',
      reviewLevel: 'rules_only',
      trustSummary: fallbackTrustSummary,
      observability,
      warnings: [...baseline.warnings, fallbackWarning],
    };

    return AnalysisResultSchema.parse(result);
  }

  const aiClassified = classifyAICandidates(aiOutcome.data.items, originalText);
  const mergedRaw = mergeRequirements(baseline.requirements, aiClassified.classified);
  const mergedRequirements = applyRequirementTraceability(mergedRaw, baseline.missingDecisions, {
    sourceDocumentId: 'initial-request',
    defaultOrigin: 'Rules',
    timestamp: `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
  });

  const baselineConflicts = baseline.conflicts ?? [];
  const aiConflicts = verifyAIContradictionProposals(
    originalText,
    aiOutcome.data.conflicts ?? [],
    baselineConflicts.length + 1,
  );
  const mergedConflicts = deduplicateConflicts([...baselineConflicts, ...aiConflicts.verified]);

  const missingRecords = detectMissingDecisionsWithTemplates(
    originalText,
    projectType,
    baseline.extractedEntities,
  );
  const missingRecordMap = new Map(missingRecords.map((r) => [r.decision.id, r]));
  const dedupedMissingRecords = baseline.missingDecisions
    .map((decision) => missingRecordMap.get(decision.id))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  const questions = generateClientQuestions(
    mergedRequirements,
    dedupedMissingRecords,
    8,
    mergedConflicts,
  );
  const brief = buildBriefFromAnalysis(projectType, mergedRequirements, baseline.missingDecisions);

  const totalConfirmedVerified = mergedRequirements
    .filter((r) => r.classification === 'Confirmed')
    .every((r) => r.verificationStatus === 'verified' && Boolean(r.sourceQuote));

  const verification = {
    totalChecked:
      baseline.verification.totalChecked +
      aiOutcome.data.items.length +
      (aiOutcome.data.conflicts?.length ?? 0),
    verifiedCount: mergedRequirements.filter((r) => r.verificationStatus === 'verified').length,
    demotedCount: baseline.verification.demotedCount + aiClassified.demotedFromExplicitCount,
    discardedCount:
      baseline.verification.discardedCount +
      aiClassified.discardedCount +
      aiConflicts.rejectedCount,
    allConfirmedVerified: totalConfirmedVerified,
  };

  const trustSummary = buildTrustSummary(
    mergedRequirements,
    baseline.missingDecisions,
    mergedConflicts,
    verification,
  );

  const observability: AnalysisObservability = {
    provider: aiOutcome.provider,
    model: aiOutcome.model,
    aiAttempted: true,
    aiSucceeded: true,
    fallbackUsed: false,
    schemaValidationStatus: aiOutcome.schemaValidationStatus,
    durationMs: Date.now() - startedAt,
  };

  const warnings = [...baseline.warnings];
  if (aiClassified.discardedCount > 0) {
    warnings.push(
      `${aiClassified.discardedCount} AI candidate(s) were rejected because their quotes could not be verified in the original request.`,
    );
  }
  if (aiConflicts.rejectedCount > 0) {
    warnings.push(
      `${aiConflicts.rejectedCount} AI conflict proposal(s) were rejected because both evidence quotes could not be verified.`,
    );
  }

  const result: AnalysisResult = {
    status: 'success',
    originalText,
    projectType,
    mode: 'ai-assisted',
    reviewLevel: 'full',
    requirements: mergedRequirements,
    missingDecisions: baseline.missingDecisions,
    extractedEntities: baseline.extractedEntities,
    conflicts: mergedConflicts,
    trustSummary,
    questions,
    brief,
    verification,
    observability,
    warnings,
    analyzedAt: new Date().toISOString(),
  };

  return AnalysisResultSchema.parse(result);
}
