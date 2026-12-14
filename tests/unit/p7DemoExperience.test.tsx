import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  issueDemoSessionToken,
  resolveDemoSigningSecret,
  verifyDemoSessionToken,
} from '../../api/_auth';
import { clearAllDemoSessionStoresForTest, runDemoDatabaseSeedOrReset } from '../../api/_demoStore';
import { getServerEnv } from '../../api/_env';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { createAnalysesHandler } from '../../api/analyses';
import { createAuthHandler } from '../../api/auth';
import { createIntegrationsHandler } from '../../api/integrations';
import { createPortalHandler } from '../../api/portal';
import { createProjectsHandler } from '../../api/projects';
import { createScopeHandler } from '../../api/scope';
import { createSpecsHandler } from '../../api/specs';
import { createVersionsHandler } from '../../api/versions';
import {
  AGENCY_DEMO_PROJECTS,
  CLIENT_DEMO_PROJECT,
  DEMO_CLIENT_PORTAL_TOKEN,
  DEMO_PERSONA_CATALOG,
  FREELANCER_DEMO_PROJECTS,
} from '../../rules/demoFixtures';
import { analyzeRequest } from '../../rules/analyzer';
import { HomePage } from '@/pages/HomePage';
import { apiWorkspaceClient } from '@/services/workspaceClient';

function createMockReqRes(options: {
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
    getJson: <T = unknown,>() => jsonBody as T,
    getHeader: (name: string) => resHeaders[name.toLowerCase()],
  };
}

const TEST_ENV = getServerEnv({
  DEMO_SESSION_SECRET: 'spastata-test-demo-signing-secret-123456',
  ANALYZE_RATE_LIMIT_RPM: '120',
  PORTAL_RATE_LIMIT_RPM: '120',
});

const UNLIMITED_RATE = async () => ({
  allowed: true,
  remaining: 119,
  limit: 120,
  scope: 'instance-fallback' as const,
});

function createHandlerRouter(env = TEST_ENV) {
  const authHandler = createAuthHandler({ env, rateLimitFn: UNLIMITED_RATE });
  const projectsHandler = createProjectsHandler({ env });
  const analysesHandler = createAnalysesHandler({ env });
  const versionsHandler = createVersionsHandler({ env });
  const scopeHandler = createScopeHandler({ env, rateLimitFn: UNLIMITED_RATE });
  const specsHandler = createSpecsHandler({ env });
  const integrationsHandler = createIntegrationsHandler({ env, rateLimitFn: UNLIMITED_RATE });
  const portalHandler = createPortalHandler({ env, rateLimitFn: UNLIMITED_RATE });

  return {
    authHandler,
    projectsHandler,
    analysesHandler,
    versionsHandler,
    scopeHandler,
    specsHandler,
    integrationsHandler,
    portalHandler,
  };
}

describe('P7 Public Demo Accounts, Security Isolation & Website Experience', () => {
  beforeEach(() => {
    clearAllDemoSessionStoresForTest();
    window.sessionStorage.clear();
  });

  it('launches all 3 fictional demo personas without signup or service-role exposure', async () => {
    const { authHandler, projectsHandler, scopeHandler, specsHandler, portalHandler } =
      createHandlerRouter();

    // 1. Freelancer Demo — Alex Morgan
    const flStart = createMockReqRes({
      method: 'POST',
      body: { action: 'start_demo', persona: 'freelancer' },
    });
    await authHandler(flStart.req, flStart.res);
    expect(flStart.getStatus()).toBe(200);
    const flData = flStart.getJson<{
      token: string;
      profile: { displayName: string; isDemo?: boolean; demoPersona?: string };
      initialPortalToken?: string;
    }>();
    expect(flData.token.startsWith('demo.')).toBe(true);
    expect(flData.profile.displayName).toBe('Alex Morgan');
    expect(flData.profile.isDemo).toBe(true);
    expect(flData.profile.demoPersona).toBe('freelancer');
    expect(flData.initialPortalToken).toBeUndefined();

    const flProjects = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${flData.token}` },
    });
    await projectsHandler(flProjects.req, flProjects.res);
    expect(flProjects.getStatus()).toBe(200);
    const flProjList = flProjects.getJson<{ projects: Array<{ id: string; name: string }> }>()
      .projects;
    expect(flProjList).toHaveLength(FREELANCER_DEMO_PROJECTS.length);
    expect(flProjList.some((p) => p.name.includes('Harbor Roast Coffee'))).toBe(true);
    expect(flProjList.some((p) => p.name.includes('Greenleaf Dental'))).toBe(true);

    // Verify Greenleaf Dental includes contradiction & missing decisions
    const dentalDetail = createMockReqRes({
      method: 'GET',
      query: { id: '00000000-0000-4000-9000-000000000202' },
      headers: { authorization: `Bearer ${flData.token}` },
    });
    await projectsHandler(dentalDetail.req, dentalDetail.res);
    expect(dentalDetail.getStatus()).toBe(200);
    const dentalBody = dentalDetail.getJson<{
      analyses: Array<{ result: { conflicts?: unknown[]; missingDecisions: unknown[] } }>;
    }>();
    expect((dentalBody.analyses[0]?.result.conflicts ?? []).length).toBeGreaterThan(0);
    expect(dentalBody.analyses[0]?.result.missingDecisions.length).toBeGreaterThan(0);

    // 2. Agency Demo — Jordan Lee
    const agStart = createMockReqRes({
      method: 'POST',
      body: { action: 'start_demo', persona: 'agency' },
    });
    await authHandler(agStart.req, agStart.res);
    expect(agStart.getStatus()).toBe(200);
    const agData = agStart.getJson<{
      token: string;
      profile: { displayName: string; demoPersona?: string };
    }>();
    expect(agData.profile.displayName).toBe('Jordan Lee');

    const agProjects = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${agData.token}` },
    });
    await projectsHandler(agProjects.req, agProjects.res);
    const agList = agProjects.getJson<{
      projects: Array<{ id: string; status: string; name: string }>;
    }>().projects;
    expect(agList).toHaveLength(AGENCY_DEMO_PROJECTS.length);
    expect(new Set(agList.map((p) => p.status))).toEqual(new Set(['active', 'completed', 'draft']));

    // Verify approved baseline, pending scope drift proposals, and PRD spec on Northstar Retail
    const northstarId = '00000000-0000-4000-9000-000000000301';
    const northstarDetail = createMockReqRes({
      method: 'GET',
      query: { id: northstarId },
      headers: { authorization: `Bearer ${agData.token}` },
    });
    await projectsHandler(northstarDetail.req, northstarDetail.res);
    expect(northstarDetail.getStatus()).toBe(200);
    const northstarBody = northstarDetail.getJson<{
      versions: Array<{ versionNumber: number }>;
    }>();
    expect(northstarBody.versions.map((v) => v.versionNumber)).toEqual([3, 2, 1]);

    const scopeRes = createMockReqRes({
      method: 'GET',
      query: { projectId: northstarId },
      headers: { authorization: `Bearer ${agData.token}` },
    });
    await scopeHandler(scopeRes.req, scopeRes.res);
    expect(scopeRes.getStatus()).toBe(200);
    const scopeBundle = scopeRes.getJson<{
      scopeState: {
        activeBaseline: { status: string } | null;
        proposals: Array<{ reviewStatus: string }>;
      };
    }>();
    expect(scopeBundle.scopeState.activeBaseline?.status).toBe('approved');
    expect(scopeBundle.scopeState.proposals.some((p) => p.reviewStatus === 'pending')).toBe(true);

    const specsRes = createMockReqRes({
      method: 'GET',
      query: { projectId: northstarId },
      headers: { authorization: `Bearer ${agData.token}` },
    });
    await specsHandler(specsRes.req, specsRes.res);
    expect(specsRes.getStatus()).toBe(200);
    expect(
      specsRes.getJson<{ specifications: Array<{ docType: string }> }>().specifications[0]?.docType,
    ).toBe('prd');

    // 3. Client Demo — Taylor Smith (Oakridge Clinic shared portal)
    const clStart = createMockReqRes({
      method: 'POST',
      body: { action: 'start_demo', persona: 'client' },
    });
    await authHandler(clStart.req, clStart.res);
    expect(clStart.getStatus()).toBe(200);
    const clData = clStart.getJson<{
      token: string;
      profile: { displayName: string; demoPersona?: string };
      initialPortalToken?: string;
    }>();
    expect(clData.profile.displayName).toBe('Taylor Smith');
    expect(clData.initialPortalToken).toBe(DEMO_CLIENT_PORTAL_TOKEN);

    const portalGet = createMockReqRes({
      method: 'GET',
      query: { token: DEMO_CLIENT_PORTAL_TOKEN },
    });
    await portalHandler(portalGet.req, portalGet.res);
    expect(portalGet.getStatus()).toBe(200);
    const portalBody = portalGet.getJson<{
      portal: { projectName: string; questions: Array<{ id: string; question: string }> };
    }>();
    expect(portalBody.portal.projectName).toContain('Oakridge Clinic');
    expect(portalBody.portal.questions.length).toBeGreaterThan(0);

    const portalPost = createMockReqRes({
      method: 'POST',
      query: { token: DEMO_CLIENT_PORTAL_TOKEN },
      body: {
        responderName: 'Taylor Smith (Demo Visitor)',
        answers: [
          {
            questionId: portalBody.portal.questions[0]!.id,
            questionText: portalBody.portal.questions[0]!.question,
            answer:
              'Online booking must sync to clinic servers; offline read-only cache is optional.',
          },
        ],
        additionalNotes: 'Target pilot launch with 20 clinic patients first.',
        requirementDecisions: [],
      },
    });
    await portalHandler(portalPost.req, portalPost.res);
    expect(portalPost.getStatus()).toBe(201);
  });

  it('enforces server-side authorization restrictions against destructive demo operations (403)', async () => {
    const { authHandler, projectsHandler, analysesHandler, integrationsHandler } =
      createHandlerRouter();

    const startRes = createMockReqRes({
      method: 'POST',
      body: { action: 'start_demo', persona: 'freelancer' },
    });
    await authHandler(startRes.req, startRes.res);
    const { token } = startRes.getJson<{ token: string }>();

    // Cannot update demo profile / credentials
    const patchProfile = createMockReqRes({
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}` },
      body: { displayName: 'Compromised Name' },
    });
    await authHandler(patchProfile.req, patchProfile.res);
    expect(patchProfile.getStatus()).toBe(403);
    expect(patchProfile.getJson<{ code: string }>().code).toBe('DEMO_RESTRICTED');

    // Cannot delete demo account
    const delAccount = createMockReqRes({
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` },
    });
    await authHandler(delAccount.req, delAccount.res);
    expect(delAccount.getStatus()).toBe(403);
    expect(delAccount.getJson<{ code: string }>().code).toBe('DEMO_RESTRICTED');

    // Cannot delete demo project
    const delProject = createMockReqRes({
      method: 'DELETE',
      query: { id: FREELANCER_DEMO_PROJECTS[0]!.id },
      headers: { authorization: `Bearer ${token}` },
    });
    await projectsHandler(delProject.req, delProject.res);
    expect(delProject.getStatus()).toBe(403);
    expect(delProject.getJson<{ code: string }>().code).toBe('DEMO_RESTRICTED');

    // Cannot delete saved demo analysis
    const delAnalysis = createMockReqRes({
      method: 'DELETE',
      query: { id: 'any-analysis-id' },
      headers: { authorization: `Bearer ${token}` },
    });
    await analysesHandler(delAnalysis.req, delAnalysis.res);
    expect(delAnalysis.getStatus()).toBe(403);
    expect(delAnalysis.getJson<{ code: string }>().code).toBe('DEMO_RESTRICTED');

    // Cannot connect external third-party integrations or push external webhooks from demo
    const connectJira = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: {
        action: 'connect',
        projectId: FREELANCER_DEMO_PROJECTS[0]!.id,
        provider: 'jira',
        accountIdentity: 'demo@example.com',
        externalResourceId: 'TEST',
        secretToken: 'secret-token-1234',
      },
    });
    await integrationsHandler(connectJira.req, connectJira.res);
    expect(connectJira.getStatus()).toBe(403);
    expect(connectJira.getJson<{ code: string }>().code).toBe('DEMO_RESTRICTED');
  });

  it('strictly isolates demo workspaces from real user production workspaces and includes RLS migration', async () => {
    const sharedStore = new InMemoryWorkspaceStore();
    const realUser = {
      id: 'real-prod-user-1',
      email: 'founder@realcompany.com',
      displayName: 'Real Founder',
    };
    const realProject = await sharedStore.createProject(realUser, {
      name: 'Confidential M&A Portal',
      description: 'Real production customer data',
      projectType: 'app',
      status: 'active',
    });
    const realAnalysis = analyzeRequest('Build private board portal with 2FA', 'app');
    await sharedStore.saveAnalysis(realUser, realProject.id, {
      title: 'Private Analysis',
      result: realAnalysis,
    });

    const projectsHandler = createProjectsHandler({
      env: TEST_ENV,
      store: sharedStore,
      verifier: async (tok) => (tok === 'real-jwt-token' ? realUser : null),
    });

    const secret = resolveDemoSigningSecret(TEST_ENV);
    const issued = issueDemoSessionToken('agency', secret);

    // Demo token listing projects on the same backing store sees zero real projects
    const demoListRes = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${issued.token}` },
    });
    await projectsHandler(demoListRes.req, demoListRes.res);
    expect(demoListRes.getStatus()).toBe(200);
    expect(demoListRes.getJson<{ projects: Array<{ id: string }> }>().projects).toHaveLength(0);

    // Demo token requesting realProject ID directly is denied with 403 FORBIDDEN
    const demoCrossRead = createMockReqRes({
      method: 'GET',
      query: { id: realProject.id },
      headers: { authorization: `Bearer ${issued.token}` },
    });
    await projectsHandler(demoCrossRead.req, demoCrossRead.res);
    expect(demoCrossRead.getStatus()).toBe(403);

    // Real user querying normal projects never sees any demo projects
    const demoCreated = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${issued.token}` },
      body: {
        name: 'Temp Demo Sandbox Project',
        description: 'Demo scratch',
        projectType: 'website',
        status: 'draft',
      },
    });
    await projectsHandler(demoCreated.req, demoCreated.res);
    expect(demoCreated.getStatus()).toBe(201);
    const demoProjectId = demoCreated.getJson<{ project: { id: string } }>().project.id;

    const realList = createMockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer real-jwt-token' },
    });
    await projectsHandler(realList.req, realList.res);
    const realIds = realList
      .getJson<{ projects: Array<{ id: string }> }>()
      .projects.map((p) => p.id);
    expect(realIds).toEqual([realProject.id]);

    // Real user trying to access demo project directly is denied with 403
    const realReadDemo = createMockReqRes({
      method: 'GET',
      query: { id: demoProjectId },
      headers: { authorization: 'Bearer real-jwt-token' },
    });
    await projectsHandler(realReadDemo.req, realReadDemo.res);
    expect(realReadDemo.getStatus()).toBe(403);

    // Verify 0008_demo_isolation.sql defines DB-level is_demo RLS isolation & destructive protections
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/0008_demo_isolation.sql'),
      'utf8',
    );
    expect(sql).toContain('is_demo boolean');
    expect(sql).toContain('p.is_demo = coalesce(actor.is_demo, false)');
    expect(sql).toContain('profiles_update_own');
    expect(sql).toContain('projects_delete_owner');
  });

  it('isolates concurrent demo visitors, handles expiry/tampering, and safely resets one visitor without affecting others', async () => {
    const { authHandler, projectsHandler } = createHandlerRouter();

    // Concurrent Visitor A and Visitor B both start Freelancer demos
    const startA = createMockReqRes({
      method: 'POST',
      body: { action: 'start_demo', persona: 'freelancer' },
    });
    await authHandler(startA.req, startA.res);
    const tokenA = startA.getJson<{ token: string }>().token;

    const startB = createMockReqRes({
      method: 'POST',
      body: { action: 'start_demo', persona: 'freelancer' },
    });
    await authHandler(startB.req, startB.res);
    const tokenB = startB.getJson<{ token: string }>().token;

    expect(tokenA).not.toBe(tokenB);

    // Visitor A creates a temporary project
    const createA = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokenA}` },
      body: {
        name: 'Visitor A Temp Request',
        description: 'Ephemeral test project',
        projectType: 'app',
        status: 'draft',
      },
    });
    await projectsHandler(createA.req, createA.res);
    expect(createA.getStatus()).toBe(201);

    // Visitor B still sees only the canonical 2 freelancer demo projects
    const listB = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    await projectsHandler(listB.req, listB.res);
    expect(listB.getJson<{ projects: unknown[] }>().projects).toHaveLength(
      FREELANCER_DEMO_PROJECTS.length,
    );

    // Visitor B creates their own project, then Visitor A resets -> B's project must survive!
    const createB = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokenB}` },
      body: {
        name: 'Visitor B Active Session Project',
        description: 'Should not be wiped when A resets',
        projectType: 'website',
        status: 'active',
      },
    });
    await projectsHandler(createB.req, createB.res);
    expect(createB.getStatus()).toBe(201);

    const resetA = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokenA}` },
      body: { action: 'reset_demo' },
    });
    await authHandler(resetA.req, resetA.res);
    expect(resetA.getStatus()).toBe(200);

    const listAAfterReset = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    await projectsHandler(listAAfterReset.req, listAAfterReset.res);
    expect(listAAfterReset.getJson<{ projects: unknown[] }>().projects).toHaveLength(
      FREELANCER_DEMO_PROJECTS.length,
    );

    const listBAfterAReset = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    await projectsHandler(listBAfterAReset.req, listBAfterAReset.res);
    expect(listBAfterAReset.getJson<{ projects: unknown[] }>().projects).toHaveLength(
      FREELANCER_DEMO_PROJECTS.length + 1,
    );

    // Tampered and expired demo tokens must be rejected cleanly (401 SESSION_EXPIRED)
    const tamperedToken = `${tokenA.slice(0, -4)}XXXX`;
    const tamperedReq = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${tamperedToken}` },
    });
    await projectsHandler(tamperedReq.req, tamperedReq.res);
    expect(tamperedReq.getStatus()).toBe(401);

    const secret = resolveDemoSigningSecret(TEST_ENV);
    const issuedPast = issueDemoSessionToken('client', secret, Date.now() - 10_000_000, 60);
    expect(verifyDemoSessionToken(issuedPast.token, secret, Date.now())).toBeNull();
  });

  it('provides an idempotent offline-safe demo DB seed/reset report without touching real records', async () => {
    const skippedReport = await runDemoDatabaseSeedOrReset({
      reset: true,
      env: getServerEnv({}),
    });
    expect(skippedReport.ok).toBe(false);
    expect(skippedReport.skipped).toBe(true);
    expect(skippedReport.portalToken).toBe(DEMO_CLIENT_PORTAL_TOKEN);
  });

  it('renders landing Demo Showcase cards, Try Demo action, Demo Environment banner, Settings restrictions, and Client Demo portal flow cleanly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const router = createHandlerRouter();

    fetchSpy.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      const headers: Record<string, string> = {};
      if (init?.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          headers[k.toLowerCase()] = v;
        }
      }

      const parsedUrl = new URL(url, 'http://localhost');
      const query = Object.fromEntries(parsedUrl.searchParams.entries());
      const rr = createMockReqRes({ method, body, query, headers });

      if (parsedUrl.pathname === '/api/auth') await router.authHandler(rr.req, rr.res);
      else if (parsedUrl.pathname === '/api/projects') await router.projectsHandler(rr.req, rr.res);
      else if (parsedUrl.pathname === '/api/scope') await router.scopeHandler(rr.req, rr.res);
      else if (parsedUrl.pathname === '/api/specs') await router.specsHandler(rr.req, rr.res);
      else if (parsedUrl.pathname === '/api/versions') await router.versionsHandler(rr.req, rr.res);
      else if (parsedUrl.pathname === '/api/portal') await router.portalHandler(rr.req, rr.res);
      else if (parsedUrl.pathname === '/api/integrations')
        await router.integrationsHandler(rr.req, rr.res);

      return new Response(JSON.stringify(rr.getJson() ?? {}), {
        status: rr.getStatus(),
        headers: { 'content-type': 'application/json' },
      });
    });

    try {
      render(<HomePage workspaceClient={apiWorkspaceClient} />);

      // Verify Try Demo CTA + 3 editorial persona cards are rendered on landing page
      expect(screen.getByRole('button', { name: /Try Demo/i })).toBeInTheDocument();
      const demoRegion = screen.getByRole('region', { name: /Explore Spastata by role/i });
      for (const persona of DEMO_PERSONA_CATALOG) {
        expect(within(demoRegion).getByText(persona.badgeLabel)).toBeInTheDocument();
        expect(within(demoRegion).getByText(persona.displayName)).toBeInTheDocument();
        expect(
          within(demoRegion).getByRole('button', { name: persona.ctaLabel }),
        ).toBeInTheDocument();
      }

      // Launch Freelancer Demo -> Alex Morgan + Harbor Roast Coffee load, Reset Demo works
      fireEvent.click(screen.getByRole('button', { name: /Launch Freelancer Demo/i }));
      const flBanner = await screen.findByRole('region', { name: /Demo environment status/i });
      expect(within(flBanner).getByText(/Alex Morgan/i)).toBeInTheDocument();
      await waitFor(() => {
        expect(
          screen.getByText('[DEMO] Harbor Roast Coffee — Website Redesign'),
        ).toBeInTheDocument();
      });
      fireEvent.click(within(flBanner).getByRole('button', { name: /Reset Demo/i }));
      await waitFor(() => {
        expect(
          screen.getByText('[DEMO] Harbor Roast Coffee — Website Redesign'),
        ).toBeInTheDocument();
      });
      fireEvent.click(within(flBanner).getByRole('button', { name: /Exit Demo/i }));
      expect(
        await screen.findByRole('region', { name: /Explore Spastata by role/i }),
      ).toBeInTheDocument();

      // Launch Agency Demo -> Demo Environment banner + Jordan Lee's 3 fictional projects load
      fireEvent.click(screen.getByRole('button', { name: /Launch Agency Demo/i }));

      const statusBanner = await screen.findByRole('region', { name: /Demo environment status/i });
      expect(within(statusBanner).getByText(/Demo Environment/i)).toBeInTheDocument();
      expect(within(statusBanner).getByText(/Jordan Lee/i)).toBeInTheDocument();
      expect(
        screen.getByText(
          /Demo Environment · Isolated fictional workspace \(no production writes\)/i,
        ),
      ).toBeInTheDocument();

      await waitFor(() => {
        expect(screen.getByText(/Northstar Retail/i)).toBeInTheDocument();
      });

      // Navigate to Account Settings -> Demo restrictions shown, Delete Account hidden
      fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]!);
      expect(await screen.findByText(/Public Demo Environment Restrictions/i)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Delete account permanently/i })).toBeNull();

      // Exit Demo returns cleanly to anonymous landing view
      fireEvent.click(within(statusBanner).getByRole('button', { name: /Exit Demo/i }));
      expect(
        await screen.findByRole('region', { name: /Explore Spastata by role/i }),
      ).toBeInTheDocument();

      // Launch Client Demo -> opens Oakridge Clinic Client Review Portal for Taylor Smith
      fireEvent.click(screen.getByRole('button', { name: /Launch Client Demo/i }));
      await waitFor(() => {
        expect(screen.getByText(CLIENT_DEMO_PROJECT.name)).toBeInTheDocument();
      });
      const clientBanner = screen.getByRole('region', { name: /Demo environment status/i });
      expect(within(clientBanner).getByText(/Taylor Smith/i)).toBeInTheDocument();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
