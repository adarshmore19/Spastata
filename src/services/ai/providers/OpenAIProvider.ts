import {
  AIProviderError,
  type AIProvider,
  type StructuredExtractionRequest,
  type StructuredExtractionResponse,
} from '../AIProvider';

export interface OpenAIProviderConfig {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  providerName?: string;
  fetchImpl?: typeof fetch;
}

interface ChatCompletionPayload {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * OpenAI and OpenAI-compatible Chat Completions provider using strict JSON mode.
 * Never embeds credentials in thrown errors or logs.
 */
export class OpenAIProvider implements AIProvider {
  readonly name: string;
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: OpenAIProviderConfig) {
    if (!config.apiKey.trim()) {
      throw new AIProviderError({
        message: 'AI provider API key is missing.',
        code: 'AUTH_ERROR',
        provider: config.providerName ?? 'openai',
        retryable: false,
      });
    }

    this.name = config.providerName ?? 'openai';
    this.model = config.model;
    this.apiKey = config.apiKey;
    this.baseUrl = normalizeBaseUrl(config.baseUrl ?? 'https://api.openai.com/v1');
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

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: request.temperature ?? 0,
          max_tokens: request.maxTokens ?? 1500,
          response_format: { type: 'json_object' },
          messages: request.messages,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new AIProviderError({
            message: 'AI provider authentication failed. Check server-side API credentials.',
            code: 'AUTH_ERROR',
            provider: this.name,
            retryable: false,
            statusCode: response.status,
          });
        }
        if (response.status === 429) {
          throw new AIProviderError({
            message: 'AI provider rate limit exceeded.',
            code: 'RATE_LIMIT',
            provider: this.name,
            retryable: false,
            statusCode: response.status,
          });
        }
        throw new AIProviderError({
          message: `AI provider returned HTTP ${response.status}.`,
          code: 'PROVIDER_ERROR',
          provider: this.name,
          retryable: response.status >= 500,
          statusCode: response.status,
        });
      }

      const payload = (await response.json()) as ChatCompletionPayload;
      const content = payload.choices?.[0]?.message?.content;

      if (typeof content !== 'string' || !content.trim()) {
        throw new AIProviderError({
          message: 'AI provider returned an empty completion payload.',
          code: 'INVALID_RESPONSE',
          provider: this.name,
          retryable: true,
        });
      }

      return {
        rawText: content,
        provider: this.name,
        model: this.model,
      };
    } catch (err) {
      if (err instanceof AIProviderError) {
        throw err;
      }

      if (err instanceof Error && err.name === 'AbortError') {
        throw new AIProviderError({
          message: `AI extraction timed out after ${this.timeoutMs}ms.`,
          code: 'TIMEOUT',
          provider: this.name,
          retryable: false,
        });
      }

      throw new AIProviderError({
        message: 'Network error while contacting AI extraction provider.',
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
