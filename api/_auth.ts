import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { DemoPersona } from '../src/lib/types';
import { DEMO_PERSONA_CATALOG } from '../rules/demoFixtures';
import type { ServerEnv } from './_env';
import { createSupabaseAdminClient } from './_supabase';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  isDemo?: boolean;
  demoPersona?: DemoPersona;
  demoSessionId?: string;
}

export type TokenVerifier = (accessToken: string) => Promise<AuthenticatedUser | null>;

export function setNoStoreHeaders(res: VercelResponse): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function extractBearerToken(req: VercelRequest): string | null {
  const header = req.headers?.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function extractClientIp(req: VercelRequest): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]?.trim() ?? 'unknown';
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  return 'unknown';
}

export function parseJsonBody(
  req: VercelRequest,
  res: VercelResponse,
): { ok: true; data: unknown } | { ok: false } {
  let rawBody: unknown = req.body;
  if (typeof rawBody === 'string') {
    if (!rawBody.trim()) {
      return { ok: true, data: {} };
    }
    try {
      rawBody = JSON.parse(rawBody);
    } catch {
      res.status(400).json({
        error: 'Malformed JSON payload.',
        code: 'MALFORMED_JSON',
      });
      return { ok: false };
    }
  }
  return { ok: true, data: rawBody ?? {} };
}

export function getQueryParam(req: VercelRequest, key: string): string | undefined {
  const val = req.query?.[key];
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) return val[0];
  return undefined;
}

export function extractUserFromSupabasePayload(user: {
  id: string;
  email?: string | null;
  user_metadata?: unknown;
}): AuthenticatedUser {
  const email = user.email ?? '';
  const meta =
    user.user_metadata && typeof user.user_metadata === 'object'
      ? (user.user_metadata as Record<string, unknown>)
      : undefined;
  const rawDisplay =
    typeof meta?.display_name === 'string' && meta.display_name.trim() ? meta.display_name : '';

  return {
    id: user.id,
    email,
    displayName: rawDisplay.trim() || email.split('@')[0] || 'User',
  };
}

/**
 * Verifies Supabase Auth JWT strictly server-side.
 * Never trusts unsigned frontend headers such as x-user-id.
 */
export function createSupabaseTokenVerifier(env: ServerEnv): TokenVerifier | null {
  const admin = createSupabaseAdminClient(env);
  if (!admin) return null;

  return async (accessToken: string): Promise<AuthenticatedUser | null> => {
    const { data, error } = await admin.auth.getUser(accessToken);
    if (error || !data.user) {
      return null;
    }

    return extractUserFromSupabasePayload(data.user);
  };
}

export async function requireAuthenticatedUser(
  req: VercelRequest,
  res: VercelResponse,
  verifier: TokenVerifier | null,
): Promise<AuthenticatedUser | null> {
  if (!verifier) {
    res.status(503).json({
      error: 'Authentication and persistent workspaces are not configured on the server.',
      code: 'WORKSPACE_UNCONFIGURED',
    });
    return null;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Sign in to access persistent workspaces.',
      code: 'UNAUTHORIZED',
    });
    return null;
  }

  const user = await verifier(token);
  if (!user) {
    res.status(401).json({
      error: 'Your session has expired or is invalid. Please sign in again.',
      code: 'SESSION_EXPIRED',
    });
    return null;
  }

  return user;
}

/**
 * Generates a high-entropy CSPRNG share token (raw token is shown once to the owner, never persisted).
 */
export function generateShareToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Computes the SHA-256 hex digest of a share token for safe lookup & DB storage.
 */
export function hashShareToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

const DEMO_TOKEN_PREFIX = 'demo.';
const DEMO_TOKEN_TTL_SECONDS = 4 * 60 * 60;
let cachedEphemeralDemoSecret: string | null = null;

interface DemoTokenPayload {
  sub: string;
  persona: DemoPersona;
  jti: string;
  iat: number;
  exp: number;
}

/**
 * Resolves the server-side HMAC signing secret for ephemeral public demo sessions.
 * Uses `DEMO_SESSION_SECRET`, derives from `SUPABASE_SERVICE_ROLE_KEY` when present,
 * or falls back to an in-process CSPRNG secret for local/stateless execution.
 */
export function resolveDemoSigningSecret(env: ServerEnv): string {
  if (env.DEMO_SESSION_SECRET && env.DEMO_SESSION_SECRET.trim().length >= 16) {
    return env.DEMO_SESSION_SECRET.trim();
  }
  if (env.SUPABASE_SERVICE_ROLE_KEY && env.SUPABASE_SERVICE_ROLE_KEY.trim().length > 0) {
    return createHmac('sha256', env.SUPABASE_SERVICE_ROLE_KEY.trim())
      .update('spastata-demo-signing-v1')
      .digest('hex');
  }
  if (!cachedEphemeralDemoSecret) {
    cachedEphemeralDemoSecret = randomBytes(32).toString('hex');
  }
  return cachedEphemeralDemoSecret;
}

/**
 * Mints a signed, short-lived demo session token scoped to a single fictional persona.
 */
export function issueDemoSessionToken(
  persona: DemoPersona,
  secret: string,
  nowMs: number = Date.now(),
  ttlSeconds: number = DEMO_TOKEN_TTL_SECONDS,
): { token: string; user: AuthenticatedUser; expiresAt: string } {
  const meta = DEMO_PERSONA_CATALOG.find((item) => item.persona === persona);
  if (!meta) {
    throw new Error(`Unsupported demo persona: ${String(persona)}`);
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Math.max(60, ttlSeconds);
  const jti = randomUUID();
  const payload: DemoTokenPayload = {
    sub: meta.demoUserId,
    persona,
    jti,
    iat,
    exp,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`${DEMO_TOKEN_PREFIX}${encodedPayload}`)
    .digest('base64url');

  return {
    token: `${DEMO_TOKEN_PREFIX}${encodedPayload}.${signature}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    user: {
      id: meta.demoUserId,
      email: meta.demoEmail,
      displayName: meta.displayName,
      isDemo: true,
      demoPersona: persona,
      demoSessionId: jti,
    },
  };
}

/**
 * Verifies a signed demo session bearer token (`demo.<payload>.<sig>`).
 * Returns null for expired, tampered, or structurally invalid tokens.
 */
export function verifyDemoSessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): AuthenticatedUser | null {
  if (!token.startsWith(DEMO_TOKEN_PREFIX)) return null;
  const rest = token.slice(DEMO_TOKEN_PREFIX.length);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = rest.slice(0, dotIdx);
  const providedSig = rest.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = createHmac('sha256', secret)
    .update(`${DEMO_TOKEN_PREFIX}${encodedPayload}`)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  let parsed: Partial<DemoTokenPayload>;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<DemoTokenPayload>;
  } catch {
    return null;
  }

  if (
    typeof parsed.sub !== 'string' ||
    typeof parsed.jti !== 'string' ||
    typeof parsed.exp !== 'number' ||
    (parsed.persona !== 'freelancer' && parsed.persona !== 'agency' && parsed.persona !== 'client')
  ) {
    return null;
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (parsed.exp <= nowSec) {
    return null;
  }

  const meta = DEMO_PERSONA_CATALOG.find((item) => item.persona === parsed.persona);
  if (!meta || parsed.sub !== meta.demoUserId) {
    return null;
  }

  return {
    id: meta.demoUserId,
    email: meta.demoEmail,
    displayName: meta.displayName,
    isDemo: true,
    demoPersona: parsed.persona,
    demoSessionId: parsed.jti,
  };
}
