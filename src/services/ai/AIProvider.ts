export type AIErrorCode =
  'AUTH_ERROR' | 'RATE_LIMIT' | 'TIMEOUT' | 'NETWORK_ERROR' | 'PROVIDER_ERROR' | 'INVALID_RESPONSE';

export class AIProviderError extends Error {
  readonly code: AIErrorCode;
  readonly provider: string;
  readonly retryable: boolean;
  readonly statusCode?: number;

  constructor(params: {
    message: string;
    code: AIErrorCode;
    provider: string;
    retryable: boolean;
    statusCode?: number;
  }) {
    super(params.message);
    this.name = 'AIProviderError';
    this.code = params.code;
    this.provider = params.provider;
    this.retryable = params.retryable;
    this.statusCode = params.statusCode;
  }
}

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface StructuredExtractionRequest {
  messages: readonly ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface StructuredExtractionResponse {
  rawText: string;
  provider: string;
  model: string;
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  extractStructured(request: StructuredExtractionRequest): Promise<StructuredExtractionResponse>;
}
