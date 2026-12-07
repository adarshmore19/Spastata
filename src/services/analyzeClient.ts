import { AnalysisResultSchema } from '@/lib/schemas';
import type { AnalysisResult, AnalyzeRequest } from '@/lib/types';

export class AnalyzeClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AnalyzeClientError';
    this.status = status;
  }
}

/**
 * Stateless client wrapper for POST /api/analyze.
 * Validates the server response against AnalysisResultSchema before returning it to the UI.
 */
export async function analyzeRequest(
  payload: AnalyzeRequest,
  signal?: AbortSignal,
): Promise<AnalysisResult> {
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}.`;
    throw new AnalyzeClientError(message, response.status);
  }

  return AnalysisResultSchema.parse(data);
}
