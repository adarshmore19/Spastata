import {
  AIProviderError,
  type AIProvider,
  type StructuredExtractionRequest,
  type StructuredExtractionResponse,
} from '../AIProvider';

export interface GeminiProviderConfig {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface GeminiGenerateContentPayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Google Gemini Developer API provider supporting AQ.* and AIza* server-side keys
 * via the x-goog-api-key header and structured JSON mode.
 */
export class GeminiProvider implements AIProvider {
  readonly name = 'gemini';
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: GeminiProviderConfig) {
    if (!config.apiKey.trim()) {
      throw new AIProviderError({
        message: 'Gemini API key is missing.',
        code: 'AUTH_ERROR',
        provider: 'gemini',
        retryable: false,
      });
    }

    this.model = config.model;
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? 12_000;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async extractStructured(
    request: StructuredExtractionRequest,
  ): Promise<StructuredExtractionResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort('timeout'), this.timeoutMs);

    const onExternalAbort = () => controller.abort('aborted');
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const systemText = request.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const contents = request.messages
      .filter((m) => m.role === 'user')
      .map((m) => ({
        role: 'user',
        parts: [{ text: m.content }],
      }));

    try {
      const endpoint = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
      const response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          contents,
          generationConfig: {
            temperature: request.temperature ?? 0,
            maxOutputTokens: request.maxTokens ?? 1500,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new AIProviderError({
            message: 'Gemini API authentication failed. Check server-side API credentials.',
            code: 'AUTH_ERROR',
            provider: this.name,
            retryable: false,
            statusCode: response.status,
          });
        }
        if (response.status === 429) {
          throw new AIProviderError({
            message: 'Gemini API rate limit exceeded.',
            code: 'RATE_LIMIT',
            provider: this.name,
            retryable: false,
            statusCode: response.status,
          });
        }
        throw new AIProviderError({
          message: `Gemini API returned HTTP ${response.status}.`,
          code: 'PROVIDER_ERROR',
          provider: this.name,
          retryable: response.status >= 500,
          statusCode: response.status,
        });
      }

      const payload = (await response.json()) as GeminiGenerateContentPayload;
      const text = payload.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim();

      if (!text) {
        throw new AIProviderError({
          message: 'Gemini API returned an empty completion payload.',
          code: 'INVALID_RESPONSE',
          provider: this.name,
          retryable: true,
        });
      }

      return {
        rawText: text,
        provider: this.name,
        model: this.model,
      };
    } catch (err) {
      if (err instanceof AIProviderError) {
        throw err;
      }

      if (err instanceof Error && err.name === 'AbortError') {
        throw new AIProviderError({
          message: `Gemini extraction timed out after ${this.timeoutMs}ms.`,
          code: 'TIMEOUT',
          provider: this.name,
          retryable: false,
        });
      }

      throw new AIProviderError({
        message: 'Network error while contacting Gemini API.',
        code: 'NETWORK_ERROR',
        provider: this.name,
        retryable: false,
      });
    } finally {
      clearTimeout(timeoutId);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
