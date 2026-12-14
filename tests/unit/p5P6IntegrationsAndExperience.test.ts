import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import {
  assertSafeHttpsUrl,
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  fetchWithRetry,
  verifyWebhookHmacSha256,
} from '../../api/_integrations';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createIntegrationsHandler } from '../../api/integrations';

function mockReqRes(options: {
  method?: string;
  body?: unknown;
  query?: Record<string, string>;
  headers?: Record<string, string>;
}) {
  let statusCode = 200;
  let jsonBody: unknown = undefined;
  const resHeaders: Record<string, string> = {};
  const req = {
    method: options.method ?? 'GET',
    body: options.body,
    query: options.query ?? {},
    headers: options.headers ?? {},
  } as unknown as VercelRequest;
  const res = {
    setHeader(name: string, value: string) {
      resHeaders[name.toLowerCase()] = value;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      jsonBody = payload;
      return res;
    },
    end() {
      return res;
    },
  } as unknown as VercelResponse;
  return {
    req,
    res,
    getStatus: () => statusCode,
    getBody: <T = Record<string, unknown>>() => jsonBody as T,
    getHeaders: () => resHeaders,
  };
}

const USER_A: AuthenticatedUser = {
  id: 'int-user-a',
  email: 'alice@spastata.dev',
  displayName: 'Alice',
};
const USER_B: AuthenticatedUser = {
  id: 'int-user-b',
  email: 'bob@spastata.dev',
  displayName: 'Bob',
};

describe('P5–P6 Integrations, Credential Encryption, SSRF Guard, Notifications & Global Search', () => {
  it('encrypts secrets with AES-256-GCM, blocks SSRF private URLs, retries transient 429s, and verifies webhook HMAC', async () => {
    const cipher = encryptIntegrationSecret('ghp_secret_test_token', 'test-key-32-chars');
    expect(cipher.startsWith('v1:')).toBe(true);
    expect(cipher).not.toContain('ghp_secret_test_token');
    expect(decryptIntegrationSecret(cipher, 'test-key-32-chars')).toBe('ghp_secret_test_token');

    expect(() => assertSafeHttpsUrl('http://api.github.com')).toThrow(/HTTPS/i);
    expect(() => assertSafeHttpsUrl('https://localhost:3000')).toThrow(/blocked/i);
    expect(() => assertSafeHttpsUrl('https://169.254.169.254/latest')).toThrow(/blocked/i);
    expect(assertSafeHttpsUrl('https://api.github.com/repos/a/b').hostname).toBe('api.github.com');

    let calls = 0;
    const flakyFetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const res = await fetchWithRetry(
      'https://api.github.com/repos/org/app/issues',
      { method: 'GET' },
      flakyFetch as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(calls).toBe(2);

    const body = '{"event":"ping"}';
    const { createHmac } = await import('node:crypto');
    const sig = `sha256=${createHmac('sha256', 'wh-secret').update(body).digest('hex')}`;
    expect(verifyWebhookHmacSha256('wh-secret', body, sig)).toBe(true);
    expect(verifyWebhookHmacSha256('wh-secret', body, 'sha256=deadbeef')).toBe(false);
  });

  it('requires explicit confirmation for GitHub/Jira/Linear issue creation, blocks unapproved stories, prevents duplicates, and enforces cross-user isolation', async () => {
    const store = new InMemoryWorkspaceStore();
    await store.getOrCreateProfile(USER_A);
    await store.getOrCreateProfile(USER_B);

    const projA = await store.createProject(USER_A, {
      name: 'Alpha Checkout',
      description: 'Stripe billing portal',
      projectType: 'app',
      status: 'active',
    });
    const projB = await store.createProject(USER_B, {
      name: 'Secret Project B',
      description: 'Confidential healthcare workflow',
      projectType: 'app',
      status: 'active',
    });
    void projB;

    const anaA = await store.saveAnalysis(USER_A, projA.id, {
      title: 'Core Spec',
      result: {
        status: 'success',
        originalText: 'Build Stripe checkout integration.',
        projectType: 'app',
        mode: 'rules-only',
        reviewLevel: 'rules_only',
        requirements: [
          {
            id: 'REQ-001',
            category: 'functional',
            classification: 'Confirmed',
            label: 'Build Stripe checkout integration',
            sourceQuote: 'Build Stripe checkout integration.',
            explanation: 'Verified',
            verificationStatus: 'verified',
            origin: 'Rules',
            priority: 'high',
            approvalStatus: 'Approved',
          },
          {
            id: 'REQ-002',
            category: 'functional',
            classification: 'Confirmed',
            label: 'Unapproved AI suggestion',
            sourceQuote: 'Build Stripe checkout integration.',
            explanation: 'AI proposal',
            verificationStatus: 'verified',
            origin: 'AI',
            priority: 'low',
            approvalStatus: 'Pending',
          },
        ],
        missingDecisions: [],
        extractedEntities: [],
        questions: [],
        brief: {
          projectType: 'app',
          summary: 'Checkout app',
          objectives: [],
          deliverables: [],
          constraints: [],
          timeline: 'To be confirmed',
          responsibilities: [],
          confirmedItems: [],
          unclearItems: [],
          missingDecisions: [],
        },
        verification: {
          totalChecked: 2,
          verifiedCount: 2,
          demotedCount: 0,
          discardedCount: 0,
          allConfirmedVerified: true,
        },
        warnings: [],
        analyzedAt: '2026-12-01T00:00:00.000Z',
      },
    });
    void anaA;

    const specA = await store.createSpecification(USER_A, projA.id, { docType: 'user_stories' });

    const mockFetch = vi.fn(async (url: string | URL) => {
      const target = String(url);
      if (target.includes('api.github.com')) {
        return new Response(
          JSON.stringify({
            number: 42,
            html_url: 'https://github.com/org/repo/issues/42',
            state: 'open',
          }),
          { status: 201 },
        );
      }
      if (target.includes('atlassian.net')) {
        return new Response(JSON.stringify({ key: 'SPA-7' }), { status: 201 });
      }
      return new Response(
        JSON.stringify({
          data: {
            issueCreate: {
              success: true,
              issue: {
                identifier: 'LIN-9',
                url: 'https://linear.app/issue/LIN-9',
                state: { name: 'Todo' },
              },
            },
          },
        }),
        { status: 200 },
      );
    });

    const ghConn = await store.connectIntegration(USER_A, projA.id, {
      provider: 'github',
      accountIdentity: 'alice-org',
      externalResourceId: 'alice-org/checkout',
      secretToken: 'ghp_live_mock_token',
    });
    // Ensure token never exposed back
    expect(JSON.stringify(ghConn)).not.toContain('ghp_live_mock_token');

    // Unconfirmed push rejected
    await expect(
      store.pushStoriesToIntegration(USER_A, projA.id, {
        integrationId: ghConn.id,
        specId: specA.id,
        storyIds: ['US-001'],
        confirmedPush: false,
        fetchImpl: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/Explicit confirmation/i);

    // Unapproved story blocked
    await expect(
      store.pushStoriesToIntegration(USER_A, projA.id, {
        integrationId: ghConn.id,
        specId: specA.id,
        storyIds: ['US-002'],
        confirmedPush: true,
        fetchImpl: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/not Approved/i);

    // Approved story succeeds once, duplicate second time
    const firstPush = await store.pushStoriesToIntegration(USER_A, projA.id, {
      integrationId: ghConn.id,
      specId: specA.id,
      storyIds: ['US-001'],
      confirmedPush: true,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(firstPush.createdLinks[0]?.externalIssueKey).toBe('#42');

    const secondPush = await store.pushStoriesToIntegration(USER_A, projA.id, {
      integrationId: ghConn.id,
      specId: specA.id,
      storyIds: ['US-001'],
      confirmedPush: true,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(secondPush.createdLinks).toHaveLength(0);
    expect(secondPush.skippedDuplicates).toEqual(['US-001']);

    // Global search enforces strict ownership boundary (Alice cannot find Bob's confidential project)
    const aliceSearch = await store.globalSearch(USER_A.id, 'Confidential healthcare');
    expect(aliceSearch).toHaveLength(0);
    const aliceFound = await store.globalSearch(USER_A.id, 'Stripe checkout');
    expect(aliceFound.some((r) => r.projectId === projA.id)).toBe(true);

    // Notifications created & markable read
    const notifs = await store.listNotifications(USER_A.id);
    expect(notifs.some((n) => n.category === 'integration_sync')).toBe(true);
    await store.markNotificationRead(USER_A.id, notifs[0]!.id);
    const afterRead = await store.listNotifications(USER_A.id);
    expect(afterRead[0]?.read).toBe(true);

    // API route blocks cross-user access & enforces Cache-Control: no-store
    const handler = createIntegrationsHandler({
      store,
      verifier: async (t) => (t === 'tok-b' ? USER_B : USER_A),
      rateLimitFn: async () => ({
        allowed: true,
        remaining: 10,
        limit: 20,
        scope: 'instance-fallback',
      }),
    });
    const hijack = mockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer tok-b' },
      query: { projectId: projA.id },
    });
    await handler(hijack.req, hijack.res);
    expect(hijack.getStatus()).toBe(403);
    expect(hijack.getHeaders()['cache-control']).toBe('no-store');
  });

  it('verifies SQL migrations 0005 & 0006 enforce RLS and column-level credential protection', () => {
    const schema = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/0005_final_p3_p6_schema.sql'),
      'utf8',
    );
    const rls = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/0006_final_rls_policies.sql'),
      'utf8',
    );
    expect(schema).toContain('unique (integration_id, source_story_id)');
    expect(schema).toContain('unique (user_id, dedup_key)');
    expect(rls).toContain('revoke select (token_ciphertext) on public.project_integrations');
    expect(rls).toContain('alter table public.project_specifications enable row level security');
    expect(rls).toContain('alter table public.project_documents enable row level security');
  });
});
