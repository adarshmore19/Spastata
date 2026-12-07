import { createHash } from 'node:crypto';

export interface RateLimitParams {
  clientIp: string;
  limitPerMinute: number;
  redisUrl?: string;
  redisToken?: string;
  fetchImpl?: typeof fetch;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  limit: number;
  scope: 'distributed-redis' | 'instance-fallback';
}

const instanceFallbackBuckets = new Map<string, { count: number; resetAtMs: number }>();

function hashClientKey(clientIp: string): string {
  return createHash('sha256').update(`spastata-rl:${clientIp}`).digest('hex').slice(0, 24);
}

/**
 * Shared Upstash Redis REST rate limiter for distributed serverless enforcement.
 * Falls back explicitly to per-instance limiting when Redis credentials are not configured.
 */
export async function checkRateLimit(params: RateLimitParams): Promise<RateLimitDecision> {
  const { clientIp, limitPerMinute, redisUrl, redisToken, fetchImpl = fetch } = params;
  const hashedKey = hashClientKey(clientIp);
  const minuteBucket = Math.floor(Date.now() / 60_000);
  const key = `spastata:rl:${hashedKey}:${minuteBucket}`;

  if (redisUrl && redisToken) {
    try {
      const normalizedUrl = redisUrl.replace(/\/+$/, '');
      const response = await fetchImpl(`${normalizedUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', key],
          ['EXPIRE', key, 65, 'NX'],
        ]),
      });

      if (response.ok) {
        const results = (await response.json()) as Array<{ result?: number }>;
        const currentCount = Number(results[0]?.result ?? 1);
        return {
          allowed: currentCount <= limitPerMinute,
          remaining: Math.max(0, limitPerMinute - currentCount),
          limit: limitPerMinute,
          scope: 'distributed-redis',
        };
      }
    } catch {
      // Fail-open on transient Redis outages rather than blocking legitimate requests.
    }
  }

  // Non-distributed fallback when shared Redis is not configured (e.g., local dev).
  const now = Date.now();
  const existing = instanceFallbackBuckets.get(hashedKey);
  if (!existing || now >= existing.resetAtMs) {
    instanceFallbackBuckets.set(hashedKey, { count: 1, resetAtMs: now + 60_000 });
    return {
      allowed: true,
      remaining: Math.max(0, limitPerMinute - 1),
      limit: limitPerMinute,
      scope: 'instance-fallback',
    };
  }

  existing.count += 1;
  return {
    allowed: existing.count <= limitPerMinute,
    remaining: Math.max(0, limitPerMinute - existing.count),
    limit: limitPerMinute,
    scope: 'instance-fallback',
  };
}
