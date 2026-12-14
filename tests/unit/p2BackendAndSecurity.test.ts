import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createScopeHandler } from '../../api/scope';
import { analyzeRequest } from '../../rules/analyzer';
import { buildBriefFromAnalysis } from '../../src/lib/briefBuilder';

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
  id: 'user-a',
  email: 'alice@spastata.dev',
  displayName: 'Alice Owner',
};

const USER_B: AuthenticatedUser = {
  id: 'user-b',
  email: 'bob@spastata.dev',
  displayName: 'Bob Outsider',
};

async function seedProjectWithApprovedVersion(
  store: InMemoryWorkspaceStore,
  user: AuthenticatedUser,
) {
  await store.getOrCreateProfile(user);
  const project = await store.createProject(user, {
    name: 'E-Commerce Core',
    description: 'Approved initial scope',
    projectType: 'website',
    status: 'active',
  });
  const analyzed = analyzeRequest(
    'Build a 5 page website with user registration and works completely offline.',
    'website',
  );
  const saved = await store.saveAnalysis(user, project.id, {
    title: 'Initial Spec',
    result: analyzed,
  });
  const version = await store.createVersion(user, project.id, {
    analysisId: saved.id,
    description: 'Signed v1',
    approvalStatus: 'approved',
    briefSnapshot: buildBriefFromAnalysis(
      'website',
      analyzed.requirements,
      analyzed.missingDecisions,
    ),
    requirementSnapshot: analyzed.requirements,
    missingSnapshot: analyzed.missingDecisions,
    conflictSnapshot: [],
  });
  return { project, saved, version };
}

describe('P2 Approval Workflows, Baseline Immutability & Cross-Project Security', () => {
  it('enforces baseline confirmation, single active approved baseline supersession, and partial proposal approval', async () => {
    const store = new InMemoryWorkspaceStore();
    const { project, version } = await seedProjectWithApprovedVersion(store, USER_A);

    const handler = createScopeHandler({
      store,
      verifier: async (tok) => (tok === 'tok-a' ? USER_A : tok === 'tok-b' ? USER_B : null),
    });

    // Reject missing confirmation
    const unconfirmed = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-a' },
      body: {
        action: 'create_baseline',
        projectId: project.id,
        sourceVersionId: version.id,
        name: 'Baseline One',
        approveImmediately: true,
        confirmedApproval: false,
      },
    });
    await handler(unconfirmed.req, unconfirmed.res);
    expect(unconfirmed.getStatus()).toBe(400);

    // Create draft then approve with confirmation
    const draft = await store.createScopeBaseline(USER_A, project.id, {
      sourceVersionId: version.id,
      name: 'Baseline One',
    });
    const baselineOne = await store.reviewScopeBaseline(USER_A, draft.id, {
      action: 'approve',
      confirmedApproval: true,
    });
    expect(baselineOne.status).toBe('approved');

    // Second approved baseline supersedes the first cleanly
    const baselineTwo = await store.createScopeBaseline(USER_A, project.id, {
      sourceVersionId: version.id,
      name: 'Baseline Two',
      approveImmediately: true,
      confirmedApproval: true,
    });
    expect(baselineTwo.status).toBe('approved');
    expect(store.scopeBaselines.get(baselineOne.id)?.status).toBe('superseded');

    // Analyze incoming changes: 1 addition + 1 conflict ("8 pages" vs baselined "5 page")
    const analyzedChanges = await store.analyzeScopeChange(USER_A, project.id, {
      incomingText: 'Add online payment integration. Build 8 pages.',
      sourceType: 'client_message',
    });
    const addProp = analyzedChanges.proposals.find((p) => p.classification === 'added');
    const conflictProp = analyzedChanges.proposals.find(
      (p) => p.classification === 'potential_conflict',
    );
    expect(addProp).toBeDefined();
    expect(conflictProp).toBeDefined();

    // Conflict approval MUST fail without rationale
    await expect(
      store.reviewScopeProposals(USER_A, project.id, {
        decisions: [{ proposalId: conflictProp!.id, decision: 'approved' }],
      }),
    ).rejects.toThrow(/without an explicit resolution explanation/i);

    // Partial approval: approve addition, reject conflict with rationale
    const reviewOutcome = await store.reviewScopeProposals(USER_A, project.id, {
      decisions: [
        { proposalId: addProp!.id, decision: 'approved', note: 'Approved in Phase 2 change order' },
        {
          proposalId: conflictProp!.id,
          decision: 'rejected',
          note: 'Five-page baseline limit remains mandatory',
        },
      ],
      versionDescription: 'Approved payment integration',
    });

    expect(reviewOutcome.newVersion).toBeDefined();
    expect(reviewOutcome.newVersion!.versionNumber).toBe(2);
    // Original baseline remains immutable
    expect(store.scopeBaselines.get(baselineTwo.id)?.approvedRequirements).toHaveLength(
      baselineTwo.approvedRequirements.length,
    );
    expect(
      reviewOutcome.newVersion!.requirementSnapshot.some((r) =>
        r.label.toLowerCase().includes('payment'),
      ),
    ).toBe(true);
  });

  it('blocks unauthorized users, missing tokens, and enforces Cache-Control: no-store on /api/scope', async () => {
    const store = new InMemoryWorkspaceStore();
    const { project, version } = await seedProjectWithApprovedVersion(store, USER_A);
    await store.getOrCreateProfile(USER_B);

    const handler = createScopeHandler({
      store,
      verifier: async (tok) => (tok === 'tok-a' ? USER_A : tok === 'tok-b' ? USER_B : null),
    });

    // Missing token -> 401
    const anon = mockReqRes({
      method: 'GET',
      query: { projectId: project.id },
    });
    await handler(anon.req, anon.res);
    expect(anon.getStatus()).toBe(401);
    expect(anon.getHeaders()['cache-control']).toBe('no-store');

    // Cross-project access by User B -> 403
    const crossRead = mockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer tok-b' },
      query: { projectId: project.id },
    });
    await handler(crossRead.req, crossRead.res);
    expect(crossRead.getStatus()).toBe(403);

    const crossMutate = mockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer tok-b' },
      body: {
        action: 'create_baseline',
        projectId: project.id,
        sourceVersionId: version.id,
        name: 'Hijack Baseline',
      },
    });
    await handler(crossMutate.req, crossMutate.res);
    expect(crossMutate.getStatus()).toBe(403);
  });

  it('verifies SQL migrations enable RLS, immutability triggers, and single-active-baseline index', () => {
    const schemaSql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/0003_p2_scope_intelligence.sql'),
      'utf8',
    );
    const rlsSql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/0004_p2_rls_policies.sql'),
      'utf8',
    );

    expect(schemaSql).toContain('uniq_scope_baseline_active_approved');
    expect(schemaSql).toContain('prevent_scope_baseline_mutation');
    expect(schemaSql).toContain('approve_scope_baseline_tx');
    expect(rlsSql).toContain('alter table public.scope_baselines enable row level security');
    expect(rlsSql).toContain('alter table public.scope_change_proposals enable row level security');
    expect(rlsSql).toContain('public.can_edit_project(project_id)');
  });
});
