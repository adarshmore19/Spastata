import type { AnalysisResult, AnalyzeRequest, ProjectType } from '@/lib/types';
import { analyzeRequest as analyzeWithRulesEngine } from '@rules/analyzer';
import { analyzeRequest as analyzeViaApi } from './analyzeClient';
import { analyzeRequestMock } from './mockAnalyzer';

/**
 * Clean service boundary decoupling the React UI from the underlying analysis provider.
 */
export interface AnalysisService {
  analyze(request: AnalyzeRequest, signal?: AbortSignal): Promise<AnalysisResult>;
}

export const mockAnalysisService: AnalysisService = {
  analyze: (request) => analyzeRequestMock(request.text, request.projectType ?? 'other'),
};

export const rulesAnalysisService: AnalysisService = {
  analyze: (request) =>
    Promise.resolve(analyzeWithRulesEngine(request.text, request.projectType ?? 'other')),
};

export const apiAnalysisService: AnalysisService = {
  analyze: (request, signal) => analyzeViaApi(request, signal),
};

/**
 * Production default calls the stateless serverless backend (POST /api/analyze).
 * Never silently mocks analysis in production.
 */
export const defaultAnalysisService: AnalysisService = apiAnalysisService;

export const DETERMINISTIC_DEMO_SCENARIO: {
  title: string;
  projectType: ProjectType;
  text: string;
} = {
  title: 'Deterministic Demo: Bakery Website',
  projectType: 'website',
  text: 'Build a modern website with 5 pages using React and Stripe checkout by June 30, 2027. We want it fast and user-friendly.',
};
