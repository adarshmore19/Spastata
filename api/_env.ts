import { z } from 'zod';

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

export const ServerEnvSchema = z.object({
  AI_PROVIDER: z.enum(['openai', 'openai-compatible', 'gemini']).default('openai'),
  AI_API_KEY: optionalNonEmptyString,
  AI_MODEL: optionalNonEmptyString,
  AI_BASE_URL: optionalUrl,
  AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(12_000),
  ANALYZE_MAX_INPUT_CHARS: z.coerce.number().int().positive().max(50_000).default(10_000),
  ANALYZE_RATE_LIMIT_RPM: z.coerce.number().int().positive().max(1_000).default(20),
  PORTAL_RATE_LIMIT_RPM: z.coerce.number().int().positive().max(1_000).default(30),
  UPSTASH_REDIS_REST_URL: optionalUrl,
  UPSTASH_REDIS_REST_TOKEN: optionalNonEmptyString,
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalNonEmptyString,
  SUPABASE_SERVICE_ROLE_KEY: optionalNonEmptyString,
  INTEGRATION_ENCRYPTION_KEY: optionalNonEmptyString,
  INTEGRATION_WEBHOOK_SECRET: optionalNonEmptyString,
  OCR_PROVIDER: z.enum(['auto', 'local-tesseract', 'http-worker', 'disabled']).default('auto'),
  OCR_ALLOW_THIRD_PARTY: z.coerce.boolean().default(false),
  OCR_WORKER_URL: optionalUrl,
  OCR_WORKER_TOKEN: optionalNonEmptyString,
  OCR_DPI: z.coerce.number().int().min(100).max(300).default(200),
  OCR_TIMEOUT_MS: z.coerce.number().int().min(2_000).max(60_000).default(25_000),
  OCR_MAX_PAGES: z.coerce.number().int().min(1).max(50).default(20),
  OCR_LANG: z.string().trim().min(2).max(32).default('eng'),
  DEMO_SESSION_SECRET: optionalNonEmptyString,
});

export type ServerEnv = Omit<z.infer<typeof ServerEnvSchema>, 'AI_MODEL' | 'AI_BASE_URL'> & {
  AI_MODEL: string;
  AI_BASE_URL: string;
};

export function hasSupabaseServerConfig(env: ServerEnv): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Validates server-side environment variables and resolves provider-appropriate defaults.
 * Never import this module from frontend code (src/).
 */
export function getServerEnv(rawEnv: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = ServerEnvSchema.parse(rawEnv);
  const isGemini = parsed.AI_PROVIDER === 'gemini';

  return {
    ...parsed,
    AI_MODEL: parsed.AI_MODEL ?? (isGemini ? 'gemini-3.5-flash-lite' : 'gpt-4o-mini'),
    AI_BASE_URL:
      parsed.AI_BASE_URL ??
      (isGemini ? 'https://generativelanguage.googleapis.com/v1beta' : 'https://api.openai.com/v1'),
  };
}

/**
 * Ensures an AI API key is configured before making model extraction calls.
 */
export function requireAiApiKey(env: ServerEnv): string {
  if (!env.AI_API_KEY) {
    throw new Error('AI_API_KEY is not configured on the server.');
  }
  return env.AI_API_KEY;
}
