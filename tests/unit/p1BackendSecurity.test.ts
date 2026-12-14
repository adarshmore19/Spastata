import type { VercelRequest, VercelResponse } from '@vercel/node';
import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createActivityHandler } from '../../api/activity';
import { createAnalysesHandler } from '../../api/analyses';
import { createAuthHandler } from '../../api/auth';
import { createPortalHandler } from '../../api/portal';
import { createProjectsHandler } from '../../api/projects';
import { createShareHandler } from '../../api/share';
import { createVersionsHandler } from '../../api/versions';
import { analyzeRequest } from '../../rules/analyzer';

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
  id: 'user-a-uuid',
  email: 'alice@example.com',
  displayName: 'Alice',
};

const USER_B: AuthenticatedUser = {
  id: 'user-b-uuid',
  email: 'bob@example.com',
  displayName: 'Bob',
};

function makeVerifier(users: Record<string, AuthenticatedUser | null>) {
  return async (token: string) => users[token] ?? null;
}

describe('P1 Backend Persistence, Auth, Isolation, Versioning & Portal Security', () => {
  it('blocks anonymous and expired sessions on workspace routes and returns 503 when DB is unconfigured', async () => {
    const store = new InMemoryWorkspaceStore();
    const verifier = makeVerifier({ 'token-a': USER_A, 'expired-token': null });
    const projectsHandler = createProjectsHandler({ store, verifier });

    // Anonymous (no Authorization header)
    const anonCall = mockReqRes({ method: 'GET' });
    await projectsHandler(anonCall.req, anonCall.res);
    expect(anonCall.getStatus()).toBe(401);
    expect(anonCall.getHeaders()['cache-control']).toBe('no-store');

    // Expired/invalid token
    const expiredCall = mockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer expired-token' },
    });
    await projectsHandler(expiredCall.req, expiredCall.res);
    expect(expiredCall.getStatus()).toBe(401);

    // Unconfigured Supabase storage in production must never report fake success
    const unconfiguredHandler = createProjectsHandler({ store: null, verifier });
    const unconfCall = mockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer token-a' },
    });
    await unconfiguredHandler(unconfCall.req, unconfCall.res);
    expect(unconfCall.getStatus()).toBe(503);
  });

  it('enforces strict cross-user ownership and isolation across projects, analyses, versions, share links, and activity', async () => {
    const store = new InMemoryWorkspaceStore();
    const verifier = makeVerifier({ 'token-a': USER_A, 'token-b': USER_B });
    const projectsHandler = createProjectsHandler({ store, verifier });
    const analysesHandler = createAnalysesHandler({ store, verifier });
    const versionsHandler = createVersionsHandler({ store, verifier });
    const shareHandler = createShareHandler({ store, verifier });
    const activityHandler = createActivityHandler({ store, verifier });

    // Alice creates a project
    const createProj = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: {
        name: 'Alice Client Site',
        description: 'Marketing site',
        projectType: 'website',
        clientName: 'Acme Bakery',
        status: 'active',
      },
    });
    await projectsHandler(createProj.req, createProj.res);
    expect(createProj.getStatus()).toBe(201);
    const aliceProjId = createProj.getBody<{ project: { id: string } }>().project.id;

    // Alice saves an analysis
    const analysis = analyzeRequest(
      'Build a clean 5-page React website with budget $4,000.',
      'website',
    );
    const saveAnalysis = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: {
        projectId: aliceProjId,
        title: 'Initial Request',
        result: analysis,
      },
    });
    await analysesHandler(saveAnalysis.req, saveAnalysis.res);
    expect(saveAnalysis.getStatus()).toBe(201);
    const analysisId = saveAnalysis.getBody<{ analysis: { id: string } }>().analysis.id;

    // Bob cannot read, modify, delete, inspect versions/share/activity of Alice's project
    const bobGetProj = mockReqRes({
      method: 'GET',
      query: { id: aliceProjId },
      headers: { authorization: 'Bearer token-b' },
    });
    await projectsHandler(bobGetProj.req, bobGetProj.res);
    expect(bobGetProj.getStatus()).toBe(403);

    const bobPatchProj = mockReqRes({
      method: 'PATCH',
      query: { id: aliceProjId },
      headers: { authorization: 'Bearer token-b' },
      body: { name: 'Hijacked' },
    });
    await projectsHandler(bobPatchProj.req, bobPatchProj.res);
    expect(bobPatchProj.getStatus()).toBe(403);

    const bobReadAnalysis = mockReqRes({
      method: 'GET',
      query: { id: analysisId },
      headers: { authorization: 'Bearer token-b' },
    });
    await analysesHandler(bobReadAnalysis.req, bobReadAnalysis.res);
    expect(bobReadAnalysis.getStatus()).toBe(403);

    const bobReadVersions = mockReqRes({
      method: 'GET',
      query: { projectId: aliceProjId },
      headers: { authorization: 'Bearer token-b' },
    });
    await versionsHandler(bobReadVersions.req, bobReadVersions.res);
    expect(bobReadVersions.getStatus()).toBe(403);

    const bobShare = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-b' },
      body: { projectId: aliceProjId, label: 'Evil link' },
    });
    await shareHandler(bobShare.req, bobShare.res);
    expect(bobShare.getStatus()).toBe(403);

    const bobActivity = mockReqRes({
      method: 'GET',
      query: { projectId: aliceProjId },
      headers: { authorization: 'Bearer token-b' },
    });
    await activityHandler(bobActivity.req, bobActivity.res);
    expect(bobActivity.getStatus()).toBe(403);
  });

  it('enforces immutable brief versions, append-only activity, and structured REQ-XXX version diffing', async () => {
    const store = new InMemoryWorkspaceStore();
    const verifier = makeVerifier({ 'token-a': USER_A });
    const projectsHandler = createProjectsHandler({ store, verifier });
    const versionsHandler = createVersionsHandler({ store, verifier });
    const activityHandler = createActivityHandler({ store, verifier });

    const projRes = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: { name: 'Portal App', projectType: 'app', status: 'active' },
    });
    await projectsHandler(projRes.req, projRes.res);
    const projectId = projRes.getBody<{ project: { id: string } }>().project.id;

    const baseline = analyzeRequest('Build a simple React portal with 5 pages.', 'app');

    // Create v1
    const v1Call = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: {
        projectId,
        description: 'v1: Initial analysis',
        approvalStatus: 'approved',
        briefSnapshot: baseline.brief,
        requirementSnapshot: baseline.requirements,
        missingSnapshot: baseline.missingDecisions,
        conflictSnapshot: baseline.conflicts ?? [],
      },
    });
    await versionsHandler(v1Call.req, v1Call.res);
    expect(v1Call.getStatus()).toBe(201);
    const v1 = v1Call.getBody<{ version: { id: string; versionNumber: number } }>().version;
    expect(v1.versionNumber).toBe(1);

    // Reject mutating or deleting historical versions
    const mutateCall = mockReqRes({
      method: 'PATCH',
      headers: { authorization: 'Bearer token-a' },
      body: { id: v1.id },
    });
    await versionsHandler(mutateCall.req, mutateCall.res);
    expect(mutateCall.getStatus()).toBe(405);

    const deleteActivity = mockReqRes({
      method: 'DELETE',
      headers: { authorization: 'Bearer token-a' },
    });
    await activityHandler(deleteActivity.req, deleteActivity.res);
    expect(deleteActivity.getStatus()).toBe(405);

    // Create v2 with edited first requirement label & newly approved requirement + fewer missing decisions
    const v2Reqs = baseline.requirements.map((r, idx) =>
      idx === 0
        ? { ...r, label: 'Updated scope count: 5 core pages', approvalStatus: 'Approved' as const }
        : r,
    );
    v2Reqs.push({
      id: 'REQ-099',
      category: 'constraint',
      classification: 'Confirmed',
      label: 'Technology specified: PostgreSQL',
      sourceQuote: 'PostgreSQL',
      explanation: 'Database requirement.',
      verificationStatus: 'verified',
      origin: 'User',
      priority: 'high',
      approvalStatus: 'Approved',
    });

    const v2Call = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: {
        projectId,
        parentVersionId: v1.id,
        description: 'v2: Client clarified database',
        approvalStatus: 'draft',
        briefSnapshot: baseline.brief,
        requirementSnapshot: v2Reqs,
        missingSnapshot: baseline.missingDecisions.slice(1),
        conflictSnapshot: [],
      },
    });
    await versionsHandler(v2Call.req, v2Call.res);
    expect(v2Call.getStatus()).toBe(201);
    const v2 = v2Call.getBody<{ version: { id: string; versionNumber: number } }>().version;
    expect(v2.versionNumber).toBe(2);

    // Compare v1 vs v2 structurally using REQ-XXX IDs
    const diffCall = mockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer token-a' },
      query: { projectId, from: v1.id, to: v2.id },
    });
    await versionsHandler(diffCall.req, diffCall.res);
    expect(diffCall.getStatus()).toBe(200);
    const diff = diffCall.getBody<{
      diff: {
        addedRequirements: Array<{ id: string }>;
        modifiedRequirements: Array<{ requirementId: string }>;
        resolvedDecisions: Array<{ id: string }>;
      };
    }>().diff;

    expect(diff.addedRequirements.some((r) => r.id === 'REQ-099')).toBe(true);
    expect(
      diff.modifiedRequirements.some((m) => m.requirementId === baseline.requirements[0]?.id),
    ).toBe(true);
    expect(diff.resolvedDecisions).toHaveLength(1);
  });

  it('validates share tokens (hashed storage, expiry, revocation), protects private fields, and performs partial submission merging', async () => {
    const store = new InMemoryWorkspaceStore();
    const verifier = makeVerifier({ 'token-a': USER_A });
    const projectsHandler = createProjectsHandler({ store, verifier });
    const analysesHandler = createAnalysesHandler({ store, verifier });
    const shareHandler = createShareHandler({ store, verifier });
    const portalHandler = createPortalHandler({ store });

    const projRes = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: { name: 'Clothing Store', projectType: 'website', status: 'active' },
    });
    await projectsHandler(projRes.req, projRes.res);
    const projectId = projRes.getBody<{ project: { id: string } }>().project.id;

    const baseline = analyzeRequest('Build 5 pages for my clothing store.', 'website');
    const saveAna = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: { projectId, title: 'Initial scope', result: baseline },
    });
    await analysesHandler(saveAna.req, saveAna.res);

    // Generate share link — store persists ONLY SHA-256 hash, rawToken returned once
    const linkRes = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: {
        projectId,
        label: 'Client Q&A Link',
        expiresInDays: 7,
        permissions: {
          readOnly: false,
          answerQuestions: true,
          approveRequirements: true,
        },
      },
    });
    await shareHandler(linkRes.req, linkRes.res);
    expect(linkRes.getStatus()).toBe(201);
    const { link, rawToken } = linkRes.getBody<{
      link: { id: string; tokenHash: string };
      rawToken: string;
    }>();
    expect(link.tokenHash).not.toBe(rawToken);
    expect(link.tokenHash).toHaveLength(64);

    // Client views portal without an account; sensitive fields excluded
    const portalGet = mockReqRes({ method: 'GET', query: { token: rawToken } });
    await portalHandler(portalGet.req, portalGet.res);
    expect(portalGet.getStatus()).toBe(200);
    const portalData = portalGet.getBody<{ portal: Record<string, unknown> }>().portal;
    expect(portalData.projectName).toBe('Clothing Store');
    expect(portalData).not.toHaveProperty('warnings');
    expect(portalData).not.toHaveProperty('observability');
    expect(portalData).not.toHaveProperty('activityEvents');

    // Client submits reply introducing 8 pages (contradiction) + budget $5,000 + approving REQ-001
    const firstReqId = baseline.requirements[0]!.id;
    const clientSubmit = mockReqRes({
      method: 'POST',
      query: { token: rawToken },
      body: {
        responderName: 'Sarah (Client)',
        answers: [
          {
            questionId: 'q-1',
            questionText: 'Pages and content?',
            answer: "Actually, we need 8 pages and we'll provide the content.",
          },
        ],
        additionalNotes: 'Budget is $5,000.',
        requirementDecisions: [{ requirementId: firstReqId, decision: 'approved' }],
      },
    });
    await portalHandler(clientSubmit.req, clientSubmit.res);
    expect(clientSubmit.getStatus()).toBe(201);
    const submissionId = clientSubmit.getBody<{ submissionId: string }>().submissionId;

    // Requirements remain UNCHANGED until owner reviews
    const workspaceBefore = await store.getProjectWorkspace(USER_A.id, projectId);
    expect(
      workspaceBefore.analyses[0]?.result.requirements.some((r) => r.sourceQuote === '8 pages'),
    ).toBe(false);

    const sub = workspaceBefore.submissions.find((s) => s.id === submissionId)!;
    expect(sub.proposals.length).toBeGreaterThanOrEqual(3);

    // Owner partially approves: approves 8 pages & content, rejects $5,000 budget proposal
    const pagesProp = sub.proposals.find((p) => p.proposedRequirement?.sourceQuote === '8 pages')!;
    const budgetProp = sub.proposals.find((p) => p.proposedRequirement?.sourceQuote === '$5,000')!;

    const reviewCall = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer token-a' },
      body: {
        action: 'review_submission',
        submissionId,
        versionDescription: 'Merged page count update from client, deferred budget',
        decisions: [
          { proposalId: pagesProp.id, decision: 'approved', note: 'Accepted 8 pages' },
          { proposalId: budgetProp.id, decision: 'rejected', note: 'Needs formal quote' },
        ],
      },
    });
    await analysesHandler(reviewCall.req, reviewCall.res);
    expect(reviewCall.getStatus()).toBe(200);
    const reviewBody = reviewCall.getBody<{
      submission: { status: string };
      updatedAnalysis: { result: { requirements: Array<{ sourceQuote: string | null }> } };
      newVersion: { versionNumber: number };
    }>();

    expect(
      reviewBody.updatedAnalysis.result.requirements.some((r) => r.sourceQuote === '8 pages'),
    ).toBe(true);
    expect(
      reviewBody.updatedAnalysis.result.requirements.some((r) => r.sourceQuote === '$5,000'),
    ).toBe(false);
    expect(reviewBody.newVersion.versionNumber).toBe(1);

    // Revoke link -> portal stops working
    const revokeCall = mockReqRes({
      method: 'DELETE',
      query: { id: link.id },
      headers: { authorization: 'Bearer token-a' },
    });
    await shareHandler(revokeCall.req, revokeCall.res);
    expect(revokeCall.getStatus()).toBe(200);

    const blockedPortal = mockReqRes({ method: 'GET', query: { token: rawToken } });
    await portalHandler(blockedPortal.req, blockedPortal.res);
    expect(blockedPortal.getStatus()).toBe(403);

    // Test expired link explicitly
    const expiredCreated = await store.createShareLink(USER_A, projectId, {
      label: 'Expired test',
      expiresInDays: 1,
      permissions: { readOnly: true, answerQuestions: false, approveRequirements: false },
    });
    const storedLink = store.shareLinks.get(expiredCreated.link.id)!;
    store.shareLinks.set(storedLink.id, {
      ...storedLink,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const expiredPortal = mockReqRes({
      method: 'GET',
      query: { token: expiredCreated.rawToken },
    });
    await portalHandler(expiredPortal.req, expiredPortal.res);
    expect(expiredPortal.getStatus()).toBe(410);

    // Delete account cleans up owned projects cleanly
    const authHandler = createAuthHandler({ store, verifier });
    const delAccount = mockReqRes({
      method: 'DELETE',
      headers: { authorization: 'Bearer token-a' },
    });
    await authHandler(delAccount.req, delAccount.res);
    expect(delAccount.getStatus()).toBe(200);
    expect(store.projects.size).toBe(0);
  });
});
