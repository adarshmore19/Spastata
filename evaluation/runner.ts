import { analyzeRequest } from '../rules/analyzer';
import { deduplicateConflicts, verifyAIContradictionProposals } from '../rules/contradictions';
import { applyRequirementTraceability, buildTrustSummary } from '../rules/traceability';
import { buildBriefFromAnalysis } from '../src/lib/briefBuilder';
import type { AnalysisResult, ProjectType } from '../src/lib/types';
import type { AIService } from '../src/services/ai/AIService';
import { EXTRACTION_PROMPT_VERSION } from '../src/services/ai/prompts/extractionPrompt';
import { runAnalysisPipeline } from '../src/services/analysis/analysisPipeline';
import { classifyAICandidates } from '../src/services/analysis/classification';
import { computeEvaluationMetrics } from './metrics';
import type {
  CategoryEvaluationBreakdown,
  DatasetSplit,
  EvaluatedCaseOutput,
  EvaluationCase,
  EvaluationMode,
  EvaluationReport,
  ModeEvaluationResult,
} from './types';

export interface EvaluationRunnerOptions {
  split: DatasetSplit;
  modes?: readonly EvaluationMode[];
  aiService?: AIService | null;
  providerName?: string;
  modelName?: string;
}

/**
 * Isolated AI-only evaluation path (deterministic quote verifier + AI proposals only,
 * without Phase 2 extractors, vague-term dictionary, or checklists).
 */
export async function runAiOnlyAnalysis(
  originalText: string,
  projectType: ProjectType,
  aiService: AIService,
): Promise<AnalysisResult> {
  const startedAt = Date.now();
  const outcome = await aiService.extract(originalText, projectType);

  if (!outcome.ok) {
    const emptyVerification = {
      totalChecked: 0,
      verifiedCount: 0,
      demotedCount: 0,
      discardedCount: 0,
      allConfirmedVerified: true,
    };
    return {
      status: 'success',
      originalText,
      projectType,
      mode: 'ai-assisted',
      reviewLevel: 'rules_only',
      requirements: [],
      missingDecisions: [],
      extractedEntities: [],
      conflicts: [],
      trustSummary: buildTrustSummary([], [], [], emptyVerification),
      questions: [],
      brief: buildBriefFromAnalysis(projectType, [], []),
      verification: emptyVerification,
      observability: {
        provider: outcome.provider,
        model: outcome.model,
        aiAttempted: true,
        aiSucceeded: false,
        fallbackUsed: true,
        schemaValidationStatus: outcome.schemaValidationStatus,
        durationMs: Date.now() - startedAt,
      },
      warnings: [`AI-only mode failed (${outcome.errorCode}).`],
      analyzedAt: new Date().toISOString(),
    };
  }

  const aiClassified = classifyAICandidates(outcome.data.items, originalText);
  const tracedRequirements = applyRequirementTraceability(aiClassified.classified, [], {
    sourceDocumentId: 'initial-request',
    defaultOrigin: 'AI',
    timestamp: `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
  });
  const aiConflicts = verifyAIContradictionProposals(originalText, outcome.data.conflicts ?? [], 1);
  const conflicts = deduplicateConflicts(aiConflicts.verified);
  const verification = {
    totalChecked: outcome.data.items.length + (outcome.data.conflicts?.length ?? 0),
    verifiedCount: tracedRequirements.filter((r) => r.verificationStatus === 'verified').length,
    demotedCount: aiClassified.demotedFromExplicitCount,
    discardedCount: aiClassified.discardedCount + aiConflicts.rejectedCount,
    allConfirmedVerified: tracedRequirements
      .filter((r) => r.classification === 'Confirmed')
      .every((r) => r.verificationStatus === 'verified' && Boolean(r.sourceQuote)),
  };

  return {
    status: 'success',
    originalText,
    projectType,
    mode: 'ai-assisted',
    reviewLevel: 'full',
    requirements: tracedRequirements,
    missingDecisions: [],
    extractedEntities: [],
    conflicts,
    trustSummary: buildTrustSummary(tracedRequirements, [], conflicts, verification),
    questions: [],
    brief: buildBriefFromAnalysis(projectType, tracedRequirements, []),
    verification,
    observability: {
      provider: outcome.provider,
      model: outcome.model,
      aiAttempted: true,
      aiSucceeded: true,
      fallbackUsed: false,
      schemaValidationStatus: outcome.schemaValidationStatus,
      durationMs: Date.now() - startedAt,
    },
    warnings: [],
    analyzedAt: new Date().toISOString(),
  };
}

function summarizeModeOutputs(
  mode: EvaluationMode,
  outputs: readonly EvaluatedCaseOutput[],
): ModeEvaluationResult {
  const { metrics, failureCases } = computeEvaluationMetrics(outputs);
  const byCategory: Partial<Record<ProjectType, CategoryEvaluationBreakdown>> = {};

  const types: ProjectType[] = ['website', 'app', 'design', 'content', 'other'];
  for (const pt of types) {
    const group = outputs.filter((o) => o.sample.projectType === pt);
    if (group.length > 0) {
      byCategory[pt] = {
        projectType: pt,
        caseCount: group.length,
        metrics: computeEvaluationMetrics(group).metrics,
      };
    }
  }

  const totalLatency = outputs.reduce((sum, entry) => sum + entry.latencyMs, 0);
  return {
    mode,
    metrics,
    byCategory,
    failureCases,
    averageLatencyMs: outputs.length > 0 ? totalLatency / outputs.length : 0,
  };
}

/**
 * Benchmarks an evaluation dataset across rules_only, ai_only, and/or combined modes.
 * Returns status: 'pending' cleanly if no evaluation cases are present.
 */
export async function runEvaluationSuite(
  cases: readonly EvaluationCase[],
  options: EvaluationRunnerOptions,
): Promise<EvaluationReport> {
  const composition: Record<ProjectType, number> = {
    website: 0,
    app: 0,
    design: 0,
    content: 0,
    other: 0,
  };
  for (const c of cases) {
    composition[c.projectType]++;
  }

  const providerName = options.providerName ?? (options.aiService ? 'configured-ai' : 'none');
  const modelName = options.modelName ?? (options.aiService ? 'configured-model' : 'rules-only');

  if (cases.length === 0) {
    return {
      split: options.split,
      status: 'pending',
      datasetSize: 0,
      datasetComposition: composition,
      evaluatedAt: new Date().toISOString(),
      modelConfig: {
        provider: providerName,
        model: modelName,
        promptVersion: EXTRACTION_PROMPT_VERSION,
      },
      modes: {},
      knownLimitations: ['Evaluation dataset split is empty; collection pending.'],
    };
  }

  const requestedModes =
    options.modes ?? (options.aiService ? ['rules_only', 'ai_only', 'combined'] : ['rules_only']);
  const modeResults: Partial<Record<EvaluationMode, ModeEvaluationResult>> = {};
  const limitations: string[] = [];

  for (const mode of requestedModes) {
    if ((mode === 'ai_only' || mode === 'combined') && !options.aiService) {
      limitations.push(
        `Mode "${mode}" was skipped because no AIService instance was provided for evaluation.`,
      );
      continue;
    }

    const outputs: EvaluatedCaseOutput[] = [];
    for (const sample of cases) {
      const t0 = performance.now();
      let result: AnalysisResult;

      if (mode === 'rules_only') {
        result = analyzeRequest(sample.text, sample.projectType);
      } else if (mode === 'ai_only') {
        result = await runAiOnlyAnalysis(sample.text, sample.projectType, options.aiService!);
      } else {
        result = await runAnalysisPipeline(sample.text, sample.projectType, {
          aiService: options.aiService,
          providerName,
          modelName,
        });
      }

      outputs.push({
        sample,
        result,
        latencyMs: performance.now() - t0,
      });
    }

    modeResults[mode] = summarizeModeOutputs(mode, outputs);
  }

  if (options.split === 'regression') {
    limitations.push(
      'Regression dataset was co-developed with Phase 2 rules; use held_out metrics for unseen generalization.',
    );
  }

  return {
    split: options.split,
    status: Object.keys(modeResults).length > 0 ? 'completed' : 'pending',
    datasetSize: cases.length,
    datasetComposition: composition,
    evaluatedAt: new Date().toISOString(),
    modelConfig: {
      provider: providerName,
      model: modelName,
      promptVersion: EXTRACTION_PROMPT_VERSION,
    },
    modes: modeResults,
    knownLimitations: limitations,
  };
}
