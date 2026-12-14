import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { IntegrationConnection, IntegrationProvider, UserStoryItem } from '../src/lib/types';

export class IntegrationSecurityError extends Error {
  constructor(
    public readonly code:
      'SSRF_BLOCKED' | 'INVALID_WEBHOOK_SIG' | 'ENCRYPTION_ERROR' | 'UPSTREAM_ERROR',
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'IntegrationSecurityError';
  }
}

const PRIVATE_IP_RE = /^(?:127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(?:1[6-9]|2\d|3[0-1])\.)/;

/**
 * Prevents SSRF by enforcing HTTPS and rejecting loopback, link-local, or RFC1918 private destinations.
 */
export function assertSafeHttpsUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new IntegrationSecurityError('SSRF_BLOCKED', 'Invalid integration endpoint URL.', 400);
  }

  if (parsed.protocol !== 'https:') {
    throw new IntegrationSecurityError(
      'SSRF_BLOCKED',
      'External integration endpoints must use HTTPS.',
      400,
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('fc00:') ||
    host.startsWith('fd00:') ||
    host.startsWith('fe80:') ||
    PRIVATE_IP_RE.test(host)
  ) {
    throw new IntegrationSecurityError(
      'SSRF_BLOCKED',
      'Private network or loopback URLs are blocked for external integrations.',
      400,
    );
  }

  return parsed;
}

function deriveAesKey(configuredKey?: string): Buffer {
  const seed = configuredKey?.trim() || 'spastata-ephemeral-dev-key-configure-in-production';
  return createHash('sha256').update(seed, 'utf8').digest();
}

export function encryptIntegrationSecret(plaintext: string, encryptionKey?: string): string {
  const key = deriveAesKey(encryptionKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptIntegrationSecret(ciphertext: string, encryptionKey?: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new IntegrationSecurityError(
      'ENCRYPTION_ERROR',
      'Malformed encrypted token format.',
      500,
    );
  }
  try {
    const key = deriveAesKey(encryptionKey);
    const iv = Buffer.from(parts[1]!, 'hex');
    const tag = Buffer.from(parts[2]!, 'hex');
    const data = Buffer.from(parts[3]!, 'hex');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    throw new IntegrationSecurityError(
      'ENCRYPTION_ERROR',
      'Unable to decrypt stored integration credential.',
      500,
    );
  }
}

export function verifyWebhookHmacSha256(
  secret: string,
  payloadText: string,
  providedSignature: string,
): boolean {
  if (!secret || !providedSignature) return false;
  const cleanedSig = providedSignature
    .replace(/^sha256=/i, '')
    .trim()
    .toLowerCase();
  const expectedHex = createHmac('sha256', secret).update(payloadText, 'utf8').digest('hex');
  const a = Buffer.from(cleanedSig, 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Bounded retry with rate-limit (429) and transient 5xx handling.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
  maxRetries = 2,
): Promise<Response> {
  assertSafeHttpsUrl(url);
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchImpl(url, init);
      if (response.status !== 429 && response.status < 500) {
        return response;
      }
      if (attempt === maxRetries) {
        return response;
      }
      const retryAfterRaw = response.headers.get('retry-after');
      const retryMs = retryAfterRaw
        ? Math.min(Number.parseInt(retryAfterRaw, 10) * 1000 || 200, 1500)
        : 150 * (attempt + 1);
      await new Promise((r) => setTimeout(r, retryMs));
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) break;
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
  }

  throw new IntegrationSecurityError(
    'UPSTREAM_ERROR',
    lastError instanceof Error
      ? lastError.message
      : 'External integration request failed after retries.',
    502,
  );
}

export function formatStoryIssueBody(story: UserStoryItem): string {
  const criteria = story.acceptanceCriteria
    .map((ac) => `- [ ] **Given** ${ac.given}, **When** ${ac.when}, **Then** ${ac.then}`)
    .join('\n');

  return [
    `**Story ID:** ${story.storyId}`,
    `**Requirement Refs:** ${story.sourceRequirementIds.join(', ') || 'None'}`,
    `**Priority:** ${story.priority}`,
    '',
    story.statement,
    '',
    '### Acceptance Criteria',
    criteria || '- Confirm acceptance criteria',
    '',
    '### Source Evidence',
    ...(story.evidenceQuotes.length > 0
      ? story.evidenceQuotes.map((q) => `> "${q}"`)
      : ['_No quote attached_']),
  ].join('\n');
}

export interface ExternalCreatedIssue {
  externalIssueKey: string;
  externalIssueUrl: string;
  title: string;
  status: string;
}

export async function createExternalIssueForStory(params: {
  provider: Exclude<IntegrationProvider, 'slack'>;
  connection: IntegrationConnection;
  secretToken: string;
  story: UserStoryItem;
  fetchImpl?: typeof fetch;
}): Promise<ExternalCreatedIssue> {
  const { provider, connection, secretToken, story, fetchImpl = fetch } = params;
  const title = `[${story.sourceRequirementIds.join(', ') || story.storyId}] ${story.goal}`;
  const body = formatStoryIssueBody(story);

  if (provider === 'github') {
    const repoSlug = connection.externalResourceId.replace(/^\/+|\/+$/g, '');
    const apiUrl = `https://api.github.com/repos/${repoSlug}/issues`;
    const res = await fetchWithRetry(
      apiUrl,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title,
          body,
          labels: ['spastata', `priority:${story.priority}`],
        }),
      },
      fetchImpl,
    );
    if (!res.ok) {
      throw new IntegrationSecurityError(
        'UPSTREAM_ERROR',
        `GitHub issue creation failed (${res.status}).`,
        502,
      );
    }
    const json = (await res.json()) as { number?: number; html_url?: string; state?: string };
    return {
      externalIssueKey: `#${json.number ?? 0}`,
      externalIssueUrl:
        json.html_url ?? `https://github.com/${repoSlug}/issues/${json.number ?? 0}`,
      title,
      status: json.state ?? 'open',
    };
  }

  if (provider === 'jira') {
    const siteBase = connection.accountIdentity.replace(/\/+$/, '');
    const apiUrl = `${siteBase}/rest/api/3/issue`;
    const res = await fetchWithRetry(
      apiUrl,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${secretToken}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            project: { key: connection.externalResourceId },
            summary: title,
            issuetype: { name: 'Story' },
            description: {
              type: 'doc',
              version: 1,
              content: [{ type: 'paragraph', content: [{ type: 'text', text: body }] }],
            },
          },
        }),
      },
      fetchImpl,
    );
    if (!res.ok) {
      throw new IntegrationSecurityError(
        'UPSTREAM_ERROR',
        `Jira issue creation failed (${res.status}).`,
        502,
      );
    }
    const json = (await res.json()) as { key?: string };
    const key = json.key ?? `${connection.externalResourceId}-0`;
    return {
      externalIssueKey: key,
      externalIssueUrl: `${siteBase}/browse/${key}`,
      title,
      status: 'To Do',
    };
  }

  // Linear GraphQL API
  const apiUrl = 'https://api.linear.app/graphql';
  const priorityMap = { high: 2, medium: 3, low: 4 } as const;
  const res = await fetchWithRetry(
    apiUrl,
    {
      method: 'POST',
      headers: {
        Authorization: secretToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: `mutation IssueCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { identifier url state { name } } } }`,
        variables: {
          input: {
            teamId: connection.externalResourceId,
            title,
            description: body,
            priority: priorityMap[story.priority],
          },
        },
      }),
    },
    fetchImpl,
  );
  if (!res.ok) {
    throw new IntegrationSecurityError(
      'UPSTREAM_ERROR',
      `Linear issue creation failed (${res.status}).`,
      502,
    );
  }
  const json = (await res.json()) as {
    data?: {
      issueCreate?: {
        success?: boolean;
        issue?: { identifier?: string; url?: string; state?: { name?: string } };
      };
    };
  };
  const issue = json.data?.issueCreate?.issue;
  if (!json.data?.issueCreate?.success || !issue?.identifier) {
    throw new IntegrationSecurityError(
      'UPSTREAM_ERROR',
      'Linear refused issue creation payload.',
      502,
    );
  }
  return {
    externalIssueKey: issue.identifier,
    externalIssueUrl: issue.url ?? 'https://linear.app',
    title,
    status: issue.state?.name ?? 'Backlog',
  };
}

export async function sendSlackSummaryNotification(params: {
  webhookUrlOrToken: string;
  channelId: string;
  projectName: string;
  eventTitle: string;
  summaryText: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const {
    webhookUrlOrToken,
    channelId,
    projectName,
    eventTitle,
    summaryText,
    fetchImpl = fetch,
  } = params;
  const sanitizedPayload = {
    text: `[Spastata • ${projectName}] *${eventTitle}*\n${summaryText}`,
    ...(webhookUrlOrToken.startsWith('xox') ? { channel: channelId } : {}),
  };

  const targetUrl = webhookUrlOrToken.startsWith('https://')
    ? webhookUrlOrToken
    : 'https://slack.com/api/chat.postMessage';

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!webhookUrlOrToken.startsWith('https://')) {
    headers.Authorization = `Bearer ${webhookUrlOrToken}`;
  }

  const res = await fetchWithRetry(
    targetUrl,
    { method: 'POST', headers, body: JSON.stringify(sanitizedPayload) },
    fetchImpl,
  );
  if (!res.ok) {
    throw new IntegrationSecurityError(
      'UPSTREAM_ERROR',
      `Slack notification delivery failed (${res.status}).`,
      502,
    );
  }
}
