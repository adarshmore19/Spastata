import type { ProjectType } from '../../lib/types';
import { AIProviderError, type AIErrorCode, type AIProvider } from './AIProvider';
import { AIExtractionOutputSchema, type AIExtractionOutput } from './extractionSchema';
import { buildExtractionMessages } from './prompts/extractionPrompt';

export type AIExtractionOutcome =
  | {
      ok: true;
      data: AIExtractionOutput;
      provider: string;
      model: string;
      schemaValidationStatus: 'passed' | 'retried_passed';
    }
  | {
      ok: false;
      provider: string;
      model: string;
      schemaValidationStatus: 'failed' | 'skipped';
      errorCode: AIErrorCode | 'SCHEMA_VALIDATION_ERROR';
      errorMessage: string;
    };

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch?.[1]?.trim() ?? trimmed;
}

function parseAndValidateOutput(
  rawText: string,
): { ok: true; data: AIExtractionOutput } | { ok: false; reason: string } {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripJsonFences(rawText));
  } catch {
    return { ok: false, reason: 'Response was not valid JSON.' };
  }

  const validated = AIExtractionOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false,
      reason: validated.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }

  return { ok: true, data: validated.data };
}

/**
 * Coordinates structured AI extraction with a single schema-repair retry
 * and strict cost/failure bounding.
 */
export class AIService {
  constructor(private readonly provider: AIProvider) {}

  async extract(
    clientRequestText: string,
    projectType: ProjectType,
    signal?: AbortSignal,
  ): Promise<AIExtractionOutcome> {
    const baseMessages = buildExtractionMessages(clientRequestText, projectType);

    let firstResponse;
    try {
      firstResponse = await this.provider.extractStructured({
        messages: baseMessages,
        temperature: 0,
        signal,
      });
    } catch (err) {
      const normalized =
        err instanceof AIProviderError
          ? err
          : new AIProviderError({
              message: 'Unexpected AI provider error.',
              code: 'PROVIDER_ERROR',
              provider: this.provider.name,
              retryable: false,
            });
      return {
        ok: false,
        provider: this.provider.name,
        model: this.provider.model,
        schemaValidationStatus: 'skipped',
        errorCode: normalized.code,
        errorMessage: normalized.message,
      };
    }

    const firstCheck = parseAndValidateOutput(firstResponse.rawText);
    if (firstCheck.ok) {
      return {
        ok: true,
        data: firstCheck.data,
        provider: firstResponse.provider,
        model: firstResponse.model,
        schemaValidationStatus: 'passed',
      };
    }

    // Retry ONCE on JSON/schema failure with strict corrective reminder (no extra retries).
    let retryResponse;
    try {
      retryResponse = await this.provider.extractStructured({
        messages: [
          ...baseMessages,
          {
            role: 'user',
            content: `Your previous response failed JSON schema validation (${firstCheck.reason}). Return ONLY valid JSON strictly matching the required schema. Do not fabricate quotes.`,
          },
        ],
        temperature: 0,
        signal,
      });
    } catch (err) {
      const normalized =
        err instanceof AIProviderError
          ? err
          : new AIProviderError({
              message: 'AI provider failed during validation retry.',
              code: 'PROVIDER_ERROR',
              provider: this.provider.name,
              retryable: false,
            });
      return {
        ok: false,
        provider: this.provider.name,
        model: this.provider.model,
        schemaValidationStatus: 'failed',
        errorCode: normalized.code,
        errorMessage: normalized.message,
      };
    }

    const secondCheck = parseAndValidateOutput(retryResponse.rawText);
    if (secondCheck.ok) {
      return {
        ok: true,
        data: secondCheck.data,
        provider: retryResponse.provider,
        model: retryResponse.model,
        schemaValidationStatus: 'retried_passed',
      };
    }

    return {
      ok: false,
      provider: retryResponse.provider,
      model: retryResponse.model,
      schemaValidationStatus: 'failed',
      errorCode: 'SCHEMA_VALIDATION_ERROR',
      errorMessage: `AI output failed schema validation twice: ${secondCheck.reason}`,
    };
  }
}
