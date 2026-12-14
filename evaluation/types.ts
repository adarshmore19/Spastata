import type { AnalysisResult, ConflictCategory, ProjectType } from '../src/lib/types';

export type DatasetSplit = 'regression' | 'development' | 'held_out';

export type EvaluationMode = 'rules_only' | 'ai_only' | 'combined';

export interface EvidenceSpanExpectation {
  quote: string;
  start?: number;
  end?: number;
}

export interface ExpectedContradictionAnnotation {
  category: ConflictCategory;
  firstQuote: string;
  secondQuote: string;
}

export interface EvaluationCase {
  id: string;
  split: DatasetSplit;
  title: string;
  projectType: ProjectType;
  text: string;
  expectedConfirmed?: readonly string[];
  expectedUnclear?: readonly string[];
  expectedMissing?: readonly string[];
  expectedVagueTerms?: readonly string[];
  expectedContradictions?: readonly ExpectedContradictionAnnotation[];
  evidenceSpans?: readonly EvidenceSpanExpectation[];
  expectedQuestions?: readonly string[];
}

export interface MetricScore {
  numerator: number;
  denominator: number;
  rate: number | null;
  unlabelledCases: number;
  definition: string;
}

export interface EvaluationMetrics {
  confirmedPrecision: MetricScore;
  confirmedRecall: MetricScore;
  confirmedF1: number | null;
  unclearPrecision: MetricScore;
  unclearRecall: MetricScore;
  missingCoverage: MetricScore;
  vaguePrecision: MetricScore;
  vagueRecall: MetricScore;
  contradictionPrecision: MetricScore;
  contradictionRecall: MetricScore;
  quoteVerificationSuccess: MetricScore;
  aiProposalVerificationRate: MetricScore;
  unsupportedBriefClaimCount: number;
  duplicateFindingRate: MetricScore;
}

export interface FailureCaseRecord {
  caseId: string;
  title: string;
  projectType: ProjectType;
  dimension: 'confirmed' | 'unclear' | 'missing' | 'vague' | 'contradiction';
  kind: 'false_positive' | 'false_negative';
  detail: string;
}

export interface CategoryEvaluationBreakdown {
  projectType: ProjectType;
  caseCount: number;
  metrics: EvaluationMetrics;
}

export interface ModeEvaluationResult {
  mode: EvaluationMode;
  metrics: EvaluationMetrics;
  byCategory: Partial<Record<ProjectType, CategoryEvaluationBreakdown>>;
  failureCases: FailureCaseRecord[];
  averageLatencyMs: number;
}

export interface EvaluationReport {
  split: DatasetSplit;
  status: 'completed' | 'pending';
  datasetSize: number;
  datasetComposition: Record<ProjectType, number>;
  evaluatedAt: string;
  modelConfig: {
    provider: string;
    model: string;
    promptVersion: string;
  };
  modes: Partial<Record<EvaluationMode, ModeEvaluationResult>>;
  knownLimitations: string[];
}

export interface EvaluatedCaseOutput {
  sample: EvaluationCase;
  result: AnalysisResult;
  latencyMs: number;
}
