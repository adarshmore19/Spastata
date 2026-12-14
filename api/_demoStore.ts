import { createHash, randomBytes } from 'node:crypto';
import type {
  AnalysisResult,
  BriefVersion,
  DemoPersona,
  Project,
  Requirement,
  SavedAnalysis,
  ShareLink,
  SharePermissions,
} from '../src/lib/types';
import { buildBriefFromAnalysis } from '../src/lib/briefBuilder';
import { analyzeRequest } from '../rules/analyzer';
import { analyzeClientReply, applyApprovedReplyProposal } from '../rules/replyMerge';
import {
  AGENCY_DEMO_PROJECTS,
  CLIENT_DEMO_PROJECT,
  DEMO_CLIENT_PORTAL_TOKEN,
  DEMO_PERSONA_CATALOG,
  FREELANCER_DEMO_PROJECTS,
  type DemoPersonaMeta,
  type DemoProjectSeed,
} from '../rules/demoFixtures';
import { hashShareToken, type AuthenticatedUser } from './_auth';
import { getServerEnv, type ServerEnv } from './_env';
import { createSupabaseAdminClient } from './_supabase';
import { InMemoryWorkspaceStore } from './_workspaceStore';

const MAX_ACTIVE_DEMO_SESSIONS = 250;
const DEMO_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

interface DemoSessionEntry {
  store: InMemoryWorkspaceStore;
  persona: DemoPersona;
  createdAtMs: number;
  lastAccessMs: number;
}

const activeDemoSessions = new Map<string, DemoSessionEntry>();
let singletonDemoPortalStore: InMemoryWorkspaceStore | null = null;

function pruneExpiredDemoSessions(nowMs: number = Date.now()): void {
  for (const [sessionId, entry] of activeDemoSessions.entries()) {
    if (nowMs - entry.lastAccessMs > DEMO_SESSION_TTL_MS) {
      activeDemoSessions.delete(sessionId);
    }
  }
  while (activeDemoSessions.size > MAX_ACTIVE_DEMO_SESSIONS) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, entry] of activeDemoSessions.entries()) {
      if (entry.lastAccessMs < oldestTime) {
        oldestTime = entry.lastAccessMs;
        oldestKey = key;
      }
    }
    if (!oldestKey) break;
    activeDemoSessions.delete(oldestKey);
  }
}

export function getDemoPersonaMeta(persona: DemoPersona): DemoPersonaMeta {
  const found = DEMO_PERSONA_CATALOG.find((item) => item.persona === persona);
  if (!found) {
    throw new Error(`Unknown demo persona: ${persona}`);
  }
  return found;
}

export function buildDemoAuthUser(
  persona: DemoPersona,
  demoSessionId: string = 'seed',
): AuthenticatedUser {
  const meta = getDemoPersonaMeta(persona);
  return {
    id: meta.demoUserId,
    email: meta.demoEmail,
    displayName: meta.displayName,
    isDemo: true,
    demoPersona: persona,
    demoSessionId,
  };
}

function getSeedsForPersona(persona: DemoPersona): readonly DemoProjectSeed[] {
  switch (persona) {
    case 'freelancer':
      return FREELANCER_DEMO_PROJECTS;
    case 'agency':
      return AGENCY_DEMO_PROJECTS;
    case 'client':
      return [CLIENT_DEMO_PROJECT];
  }
}

function approveConfirmedRequirements(requirements: readonly Requirement[]): Requirement[] {
  const now = new Date().toISOString();
  return requirements.map((req) =>
    req.classification === 'Confirmed'
      ? {
          ...req,
          approvalStatus: 'Approved',
          confirmedAt: req.confirmedAt ?? now,
        }
      : req,
  );
}

function buildUpdatedResult(
  baseResult: AnalysisResult,
  requirements: Requirement[],
  missingDecisions: AnalysisResult['missingDecisions'],
): AnalysisResult {
  const nextResult: AnalysisResult = {
    ...baseResult,
    requirements,
    missingDecisions,
  };
  return {
    ...nextResult,
    brief: buildBriefFromAnalysis(baseResult.projectType, requirements, missingDecisions),
  };
}

async function seedSingleDemoProject(
  store: InMemoryWorkspaceStore,
  owner: AuthenticatedUser,
  seed: DemoProjectSeed,
): Promise<{
  project: Project;
  analysis: SavedAnalysis;
  latestVersion: BriefVersion;
}> {
  const project = await store.createProject(owner, {
    name: seed.name,
    description: seed.description,
    projectType: seed.projectType,
    clientName: seed.clientName,
    status: seed.status,
  });

  // Preserve deterministic project ID & mark explicitly as demo
  const demoProject: Project = {
    ...project,
    id: seed.id,
    isDemo: true,
  };
  store.projects.delete(project.id);
  store.projects.set(demoProject.id, demoProject);
  for (const member of store.members) {
    if (member.projectId === project.id) {
      member.projectId = demoProject.id;
    }
  }
  for (const ev of store.activity) {
    if (ev.projectId === project.id) {
      ev.projectId = demoProject.id;
    }
  }

  const rawAnalysis = analyzeRequest(seed.requestText, seed.projectType);
  const initialRequirements = seed.createBaseline
    ? approveConfirmedRequirements(rawAnalysis.requirements)
    : rawAnalysis.requirements;
  const initialResult = buildUpdatedResult(
    rawAnalysis,
    initialRequirements,
    rawAnalysis.missingDecisions,
  );

  const savedAnalysis = await store.saveAnalysis(owner, demoProject.id, {
    title: `${seed.name} — Initial Intake`,
    result: initialResult,
    editableBrief: initialResult.brief,
  });

  let latestVersion = await store.createVersion(owner, demoProject.id, {
    analysisId: savedAnalysis.id,
    description: 'v1: Initial client intake analysis',
    approvalStatus: 'approved',
    briefSnapshot: savedAnalysis.editableBrief,
    requirementSnapshot: initialResult.requirements,
    missingSnapshot: initialResult.missingDecisions,
    conflictSnapshot: initialResult.conflicts ?? [],
  });

  let activeResult = initialResult;
  if (seed.followUpReplyText) {
    const proposals = analyzeClientReply(
      seed.followUpReplyText,
      seed.projectType,
      activeResult.requirements,
      activeResult.missingDecisions,
      2,
    );
    let nextReqs = [...activeResult.requirements];
    let nextMissing = [...activeResult.missingDecisions];
    for (const proposal of proposals) {
      const merged = applyApprovedReplyProposal(nextReqs, nextMissing, proposal, 2);
      nextReqs = merged.requirements;
      nextMissing = merged.missingDecisions;
    }
    if (seed.createBaseline) {
      nextReqs = approveConfirmedRequirements(nextReqs);
    }
    activeResult = buildUpdatedResult(activeResult, nextReqs, nextMissing);
    await store.updateAnalysis(owner, savedAnalysis.id, {
      result: activeResult,
      editableBrief: activeResult.brief,
    });
    latestVersion = await store.createVersion(owner, demoProject.id, {
      analysisId: savedAnalysis.id,
      parentVersionId: latestVersion.id,
      description: 'v2: Clarified client requirements incorporated',
      approvalStatus: 'approved',
      briefSnapshot: activeResult.brief,
      requirementSnapshot: activeResult.requirements,
      missingSnapshot: activeResult.missingDecisions,
      conflictSnapshot: activeResult.conflicts ?? [],
    });
  }

  if (seed.createPrdSpec && seed.followUpReplyText) {
    // Add an explicit v3 checkpoint for Agency multi-version diff showcase (v1 -> v3)
    const v3Reqs = approveConfirmedRequirements(activeResult.requirements).map((req) =>
      req.classification === 'Confirmed' && !req.priority
        ? { ...req, priority: 'high' as const }
        : req,
    );
    activeResult = buildUpdatedResult(activeResult, v3Reqs, activeResult.missingDecisions);
    await store.updateAnalysis(owner, savedAnalysis.id, {
      result: activeResult,
      editableBrief: activeResult.brief,
    });
    latestVersion = await store.createVersion(owner, demoProject.id, {
      analysisId: savedAnalysis.id,
      parentVersionId: latestVersion.id,
      description: 'v3: Delivery governance & priority sign-off snapshot',
      approvalStatus: 'approved',
      briefSnapshot: activeResult.brief,
      requirementSnapshot: activeResult.requirements,
      missingSnapshot: activeResult.missingDecisions,
      conflictSnapshot: activeResult.conflicts ?? [],
    });
  }

  if (seed.createBaseline) {
    await store.createScopeBaseline(owner, demoProject.id, {
      sourceVersionId: latestVersion.id,
      name: `Approved Baseline (v${latestVersion.versionNumber})`,
      scopeInclusions: ['Evidence-backed Confirmed requirements in approved brief version'],
      scopeExclusions: ['Unspecified future integrations not confirmed in baseline'],
      approveImmediately: true,
      confirmedApproval: true,
    });
  }

  if (seed.pendingScopeChangeText) {
    await store.analyzeScopeChange(owner, demoProject.id, {
      incomingText: seed.pendingScopeChangeText,
      sourceType: 'client_message',
      sourceLabel: 'Client Follow-Up Expansion (Demo)',
    });
  }

  if (seed.createPrdSpec) {
    await store.createSpecification(owner, demoProject.id, {
      docType: 'prd',
      title: `${demoProject.name} — PRD`,
      sourceVersionId: latestVersion.id,
    });
  }

  const defaultPermissions: SharePermissions = {
    readOnly: false,
    answerQuestions: true,
    approveRequirements: true,
  };

  if (seed.sharePortalToken) {
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const deterministicLink: ShareLink = {
      id: `lnk-demo-${seed.id.slice(-4)}`,
      projectId: demoProject.id,
      analysisId: savedAnalysis.id,
      createdBy: owner.id,
      label: 'Public Client Demo Portal Link',
      tokenHash: hashShareToken(seed.sharePortalToken),
      permissions: defaultPermissions,
      expiresAt,
      createdAt: new Date().toISOString(),
    };
    store.shareLinks.set(deterministicLink.id, deterministicLink);
  } else if (seed.clientSubmissionNote || seed.id.endsWith('0201')) {
    const { rawToken } = await store.createShareLink(owner, demoProject.id, {
      analysisId: savedAnalysis.id,
      label: 'Demo Client Review Link',
      expiresInDays: 30,
      permissions: defaultPermissions,
    });
    const firstQuestion = activeResult.questions[0];
    await store.submitPortalResponse(rawToken, {
      responderName: seed.clientName,
      answers: firstQuestion
        ? [
            {
              questionId: firstQuestion.id,
              questionText: firstQuestion.question,
              answer:
                seed.clientSubmissionNote ??
                'Yes, please proceed with mobile-first responsive templates; our team owns final copy.',
            },
          ]
        : [],
      additionalNotes:
        seed.clientSubmissionNote ??
        'We also want a downloadable menu PDF section reviewed before final launch.',
      requirementDecisions: [],
    });
  }

  return {
    project: demoProject,
    analysis: savedAnalysis,
    latestVersion,
  };
}

/**
 * Builds a fresh isolated InMemoryWorkspaceStore seeded deterministically for a demo persona.
 */
export async function buildPopulatedDemoStore(
  persona: DemoPersona,
  ownerUser: AuthenticatedUser = buildDemoAuthUser(persona),
): Promise<InMemoryWorkspaceStore> {
  const store = new InMemoryWorkspaceStore();
  await store.getOrCreateProfile(ownerUser);

  const seeds = getSeedsForPersona(persona);
  for (const seed of seeds) {
    await seedSingleDemoProject(store, ownerUser, seed);
  }

  // Ensure Client Demo portal token is always resolvable in Client Demo store
  if (persona === 'client' && !Array.from(store.shareLinks.values()).length) {
    await seedSingleDemoProject(store, ownerUser, CLIENT_DEMO_PROJECT);
  }

  return store;
}

/**
 * Retrieves or creates an isolated per-session InMemoryWorkspaceStore for a visitor demo token (`jti`).
 * Concurrent visitors receive completely separate stores keyed by `sessionId`.
 */
export async function getOrCreateDemoWorkspaceStore(
  sessionId: string,
  persona: DemoPersona,
): Promise<InMemoryWorkspaceStore> {
  const now = Date.now();
  pruneExpiredDemoSessions(now);

  const existing = activeDemoSessions.get(sessionId);
  if (existing && existing.persona === persona) {
    existing.lastAccessMs = now;
    return existing.store;
  }

  const user = buildDemoAuthUser(persona, sessionId);
  const store = await buildPopulatedDemoStore(persona, user);
  activeDemoSessions.set(sessionId, {
    store,
    persona,
    createdAtMs: now,
    lastAccessMs: now,
  });
  return store;
}

/**
 * Resets an active visitor demo session back to the canonical fixtures without affecting any other visitors.
 */
export async function resetDemoWorkspaceStore(
  sessionId: string,
  persona: DemoPersona,
): Promise<InMemoryWorkspaceStore> {
  const user = buildDemoAuthUser(persona, sessionId);
  const freshStore = await buildPopulatedDemoStore(persona, user);
  const now = Date.now();
  activeDemoSessions.set(sessionId, {
    store: freshStore,
    persona,
    createdAtMs: now,
    lastAccessMs: now,
  });
  return freshStore;
}

/**
 * Returns the dedicated isolated store backing `DEMO_CLIENT_PORTAL_TOKEN` for public Client Demo visitors.
 */
export async function getDemoClientPortalStore(): Promise<InMemoryWorkspaceStore> {
  if (!singletonDemoPortalStore) {
    singletonDemoPortalStore = await buildPopulatedDemoStore(
      'client',
      buildDemoAuthUser('client', 'public-portal'),
    );
  }
  return singletonDemoPortalStore;
}

/**
 * Resets the singleton public client demo portal store (used in tests and explicit demo resets).
 */
export async function resetDemoClientPortalStore(): Promise<InMemoryWorkspaceStore> {
  singletonDemoPortalStore = await buildPopulatedDemoStore(
    'client',
    buildDemoAuthUser('client', 'public-portal'),
  );
  return singletonDemoPortalStore;
}

/**
 * Clears all in-memory ephemeral demo sessions (test helper).
 */
export function clearAllDemoSessionStoresForTest(): void {
  activeDemoSessions.clear();
  singletonDemoPortalStore = null;
}

export interface DemoDatabaseSeedReport {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  reset: boolean;
  seededProfiles: number;
  seededProjects: number;
  seededShareLinks: number;
  portalToken: string;
}

function deterministicDemoUuid(namespaceKey: string): string {
  const hex = createHash('sha256').update(`spastata-demo-uuid:${namespaceKey}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Idempotently seeds (or resets) dedicated fictional `is_demo = true` records in Supabase PostgreSQL.
 * Never modifies or deletes real user profiles or non-demo projects.
 */
export async function runDemoDatabaseSeedOrReset(
  options: {
    reset?: boolean;
    env?: ServerEnv;
  } = {},
): Promise<DemoDatabaseSeedReport> {
  const env = options.env ?? getServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      ok: false,
      skipped: true,
      reset: Boolean(options.reset),
      seededProfiles: 0,
      seededProjects: 0,
      seededShareLinks: 0,
      portalToken: DEMO_CLIENT_PORTAL_TOKEN,
      reason:
        'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured. Remote PostgreSQL seeding was skipped; ephemeral API demo mode remains active.',
    };
  }

  const db = createSupabaseAdminClient(env);
  if (!db) {
    return {
      ok: false,
      skipped: true,
      reset: Boolean(options.reset),
      seededProfiles: 0,
      seededProjects: 0,
      seededShareLinks: 0,
      portalToken: DEMO_CLIENT_PORTAL_TOKEN,
      reason: 'Supabase admin client could not be initialized from server env.',
    };
  }
  const demoUserIds = DEMO_PERSONA_CATALOG.map((p) => p.demoUserId);

  if (options.reset) {
    await db.from('projects').delete().in('owner_id', demoUserIds).eq('is_demo', true);
    await db.from('profiles').delete().in('id', demoUserIds).eq('is_demo', true);
  }

  let seededProfiles = 0;
  let seededProjects = 0;
  let seededShareLinks = 0;

  for (const meta of DEMO_PERSONA_CATALOG) {
    const existingAuth = await db.auth.admin.getUserById(meta.demoUserId);
    if (!existingAuth.data?.user) {
      await db.auth.admin.createUser({
        id: meta.demoUserId,
        email: meta.demoEmail,
        password: randomBytes(32).toString('hex'),
        email_confirm: true,
        user_metadata: {
          display_name: meta.displayName,
          is_demo: true,
          demo_persona: meta.persona,
        },
      });
    }

    await db.from('profiles').upsert(
      {
        id: meta.demoUserId,
        email: meta.demoEmail,
        display_name: meta.displayName,
        is_demo: true,
      },
      { onConflict: 'id' },
    );
    seededProfiles += 1;

    const ownerUser = buildDemoAuthUser(meta.persona, 'db-seed');
    const localStore = await buildPopulatedDemoStore(meta.persona, ownerUser);

    for (const proj of localStore.projects.values()) {
      await db.from('projects').upsert(
        {
          id: proj.id,
          owner_id: meta.demoUserId,
          name: proj.name,
          description: proj.description,
          project_type: proj.projectType,
          client_name: proj.clientName ?? null,
          status: proj.status,
          is_demo: true,
          created_at: proj.createdAt,
          updated_at: proj.updatedAt,
        },
        { onConflict: 'id' },
      );
      seededProjects += 1;
    }

    const analysisIdMap = new Map<string, string>();
    let anaIdx = 0;
    for (const analysis of localStore.analyses.values()) {
      anaIdx += 1;
      const stableAnalysisId = deterministicDemoUuid(
        `${meta.persona}:analysis:${analysis.projectId}:${anaIdx}`,
      );
      analysisIdMap.set(analysis.id, stableAnalysisId);
      await db.from('analyses').upsert(
        {
          id: stableAnalysisId,
          project_id: analysis.projectId,
          created_by: meta.demoUserId,
          title: analysis.title,
          original_text: analysis.originalText,
          project_type: analysis.projectType,
          mode: analysis.mode,
          review_level: analysis.reviewLevel,
          result_json: analysis.result,
          editable_brief_json: analysis.editableBrief,
        },
        { onConflict: 'id' },
      );
    }

    const versionIdMap = new Map<string, string>();
    for (const version of localStore.versions.values()) {
      versionIdMap.set(
        version.id,
        deterministicDemoUuid(
          `${meta.persona}:version:${version.projectId}:v${version.versionNumber}`,
        ),
      );
    }
    for (const version of localStore.versions.values()) {
      const stableVersionId = versionIdMap.get(version.id) ?? version.id;
      const stableParentId = version.parentVersionId
        ? (versionIdMap.get(version.parentVersionId) ?? null)
        : null;
      const stableAnalysisId = version.analysisId
        ? (analysisIdMap.get(version.analysisId) ?? null)
        : null;
      await db.from('brief_versions').upsert(
        {
          id: stableVersionId,
          project_id: version.projectId,
          analysis_id: stableAnalysisId,
          parent_version_id: stableParentId,
          version_number: version.versionNumber,
          author_id: meta.demoUserId,
          author_name: version.authorName,
          description: version.description,
          change_summary: version.changeSummary,
          approval_status: version.approvalStatus,
          brief_snapshot: version.briefSnapshot,
          requirement_snapshot: version.requirementSnapshot,
          missing_snapshot: version.missingSnapshot,
          conflict_snapshot: version.conflictSnapshot,
        },
        { onConflict: 'id' },
      );
    }

    let linkIdx = 0;
    for (const link of localStore.shareLinks.values()) {
      linkIdx += 1;
      const stableLinkId = deterministicDemoUuid(
        `${meta.persona}:share:${link.projectId}:${linkIdx}`,
      );
      const stableAnalysisId = link.analysisId
        ? (analysisIdMap.get(link.analysisId) ?? null)
        : null;
      await db.from('share_links').upsert(
        {
          id: stableLinkId,
          project_id: link.projectId,
          analysis_id: stableAnalysisId,
          created_by: meta.demoUserId,
          label: link.label,
          token_hash: link.tokenHash,
          permissions: link.permissions,
          expires_at: link.expiresAt,
        },
        { onConflict: 'id' },
      );
      seededShareLinks += 1;
    }
  }

  return {
    ok: true,
    reset: Boolean(options.reset),
    seededProfiles,
    seededProjects,
    seededShareLinks,
    portalToken: DEMO_CLIENT_PORTAL_TOKEN,
  };
}
