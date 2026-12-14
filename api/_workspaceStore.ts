import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  buildClientSubmissionProposals,
  applyReviewedSubmissionProposals,
} from '../rules/replyMerge';
import { compareBriefVersions, formatDiffSummary } from '../rules/versionDiff';
import { buildBriefFromAnalysis } from '../src/lib/briefBuilder';
import { buildDependencyImpactSnapshot } from '../rules/dependencyGraph';
import { buildScopeBaselineDraft, validateBaselineForApproval } from '../rules/scopeBaseline';
import { detectScopeChanges, type AIScopeSemanticHint } from '../rules/scopeChangeDetector';
import { analyzeRequest } from '../rules/analyzer';
import { analyzeMultipleDocuments } from '../rules/multiDocumentIntelligence';
import { parseUploadedDocument, DocumentSecurityError } from '../rules/documentParser';
import { applyOcrConfidenceSafeguards, type PdfOcrProvider } from '../rules/ocrProvider';
import { generateSpecificationDocument } from '../rules/specGenerator';
import {
  createExternalIssueForStory,
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  IntegrationSecurityError,
  sendSlackSummaryNotification,
} from './_integrations';
import {
  executePermissionScopedSearch,
  mapDocumentRow,
  mapExternalIssueLinkRow,
  mapIntegrationRow,
  mapNotificationRow,
  mapSpecificationRow,
} from './_finalStore';
import {
  assembleScopeStateBundle,
  computeScopeProposalReview,
  ConflictApprovalBlockedError,
  mapApprovalRecordRow,
  mapBaselineRow,
  mapDependencySnapshotRow,
  mapImpactRow,
  mapProposalRow,
  type ScopeDecisionInput,
  type ScopeStateBundle,
} from './_scopeStore';
import type {
  ActivityEvent,
  ActivityEventType,
  AnalysisResult,
  ApprovalAuditRecord,
  BriefVersion,
  BriefVersionStatus,
  ClientPortalView,
  ClientSubmission,
  ClientSubmissionStatus,
  ContradictionFinding,
  CrossDocumentFinding,
  DependencyImpactSnapshot,
  DocumentVersionSnapshot,
  ExternalIssueLink,
  GlobalSearchResult,
  IntegrationConnection,
  IntegrationProvider,
  MissingDecision,
  NotificationCategory,
  Project,
  ProjectBrief,
  ProjectDocument,
  ProjectMember,
  ProjectStatus,
  ProjectType,
  Requirement,
  SavedAnalysis,
  ScopeBaseline,
  ScopeChangeImpact,
  ScopeChangeProposal,
  ScopeChangeSourceType,
  ShareLink,
  SharePermissions,
  SlackNotificationPrefs,
  SpecificationDocType,
  SpecificationDocument,
  UserProfile,
  WorkspaceNotification,
} from '../src/lib/types';
import {
  createSupabaseTokenVerifier,
  extractBearerToken,
  generateShareToken,
  hashShareToken,
  requireAuthenticatedUser,
  resolveDemoSigningSecret,
  setNoStoreHeaders,
  verifyDemoSessionToken,
  type AuthenticatedUser,
  type TokenVerifier,
} from './_auth';
import { getOrCreateDemoWorkspaceStore } from './_demoStore';
import { DEMO_PERSONA_CATALOG } from '../rules/demoFixtures';
import { getServerEnv, type ServerEnv } from './_env';
import { createSupabaseAdminClient } from './_supabase';

export class StoreError extends Error {
  constructor(
    public readonly code:
      'NOT_FOUND' | 'FORBIDDEN' | 'CONFLICT' | 'BAD_REQUEST' | 'TOKEN_REVOKED' | 'TOKEN_EXPIRED',
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

export interface ProjectWorkspaceDetail {
  project: Project;
  analyses: SavedAnalysis[];
  versions: BriefVersion[];
  shareLinks: ShareLink[];
  submissions: ClientSubmission[];
  activityEvents: ActivityEvent[];
}

export interface WorkspaceStore {
  getOrCreateProfile(user: AuthenticatedUser): Promise<UserProfile>;
  updateProfile(
    userId: string,
    patch: { displayName?: string; avatarUrl?: string | null },
  ): Promise<UserProfile>;
  deleteAccount(userId: string): Promise<void>;

  listProjects(
    userId: string,
    filters?: {
      status?: ProjectStatus | 'recent';
      search?: string;
      sort?: 'updated' | 'created' | 'name';
    },
  ): Promise<Project[]>;
  getProjectWorkspace(userId: string, projectId: string): Promise<ProjectWorkspaceDetail>;
  createProject(
    user: AuthenticatedUser,
    input: {
      name: string;
      description: string;
      projectType: ProjectType;
      clientName?: string;
      status: ProjectStatus;
    },
  ): Promise<Project>;
  updateProject(
    user: AuthenticatedUser,
    projectId: string,
    patch: {
      name?: string;
      description?: string;
      projectType?: ProjectType;
      clientName?: string | null;
      status?: ProjectStatus;
    },
  ): Promise<Project>;
  duplicateProject(user: AuthenticatedUser, projectId: string): Promise<Project>;
  deleteProject(user: AuthenticatedUser, projectId: string): Promise<void>;

  saveAnalysis(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      title: string;
      result: AnalysisResult;
      editableBrief?: ProjectBrief;
    },
  ): Promise<SavedAnalysis>;
  getAnalysis(userId: string, analysisId: string): Promise<SavedAnalysis>;
  updateAnalysis(
    user: AuthenticatedUser,
    analysisId: string,
    patch: {
      title?: string;
      editableBrief?: ProjectBrief;
      result?: AnalysisResult;
      activityType?: ActivityEventType;
      entityId?: string;
    },
  ): Promise<SavedAnalysis>;
  duplicateAnalysis(user: AuthenticatedUser, analysisId: string): Promise<SavedAnalysis>;
  deleteAnalysis(user: AuthenticatedUser, analysisId: string): Promise<void>;

  listVersions(userId: string, projectId: string): Promise<BriefVersion[]>;
  createVersion(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      analysisId?: string;
      parentVersionId?: string;
      description: string;
      approvalStatus?: BriefVersionStatus;
      briefSnapshot: ProjectBrief;
      requirementSnapshot: Requirement[];
      missingSnapshot: MissingDecision[];
      conflictSnapshot: ContradictionFinding[];
    },
  ): Promise<BriefVersion>;

  listShareLinks(userId: string, projectId: string): Promise<ShareLink[]>;
  createShareLink(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      analysisId?: string;
      label: string;
      expiresInDays: number;
      permissions: SharePermissions;
    },
  ): Promise<{ link: ShareLink; rawToken: string }>;
  revokeShareLink(user: AuthenticatedUser, linkId: string): Promise<ShareLink>;

  getPortalByToken(rawToken: string): Promise<ClientPortalView>;
  submitPortalResponse(
    rawToken: string,
    input: {
      responderName: string;
      answers: ClientSubmission['answers'];
      additionalNotes: string;
      requirementDecisions: ClientSubmission['requirementDecisions'];
    },
  ): Promise<ClientSubmission>;

  reviewSubmission(
    user: AuthenticatedUser,
    submissionId: string,
    decisions: ReadonlyArray<{
      proposalId: string;
      decision: 'approved' | 'rejected';
      note?: string;
    }>,
    versionDescription?: string,
  ): Promise<{
    submission: ClientSubmission;
    updatedAnalysis?: SavedAnalysis;
    newVersion?: BriefVersion;
  }>;

  listActivity(userId: string, projectId?: string): Promise<ActivityEvent[]>;

  // P2: Scope Intelligence Engine
  listScopeState(userId: string, projectId: string): Promise<ScopeStateBundle>;
  createScopeBaseline(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      sourceVersionId: string;
      name: string;
      scopeInclusions?: string[];
      scopeExclusions?: string[];
      approveImmediately?: boolean;
      confirmedApproval?: boolean;
    },
  ): Promise<ScopeBaseline>;
  reviewScopeBaseline(
    user: AuthenticatedUser,
    baselineId: string,
    input: { action: 'approve' | 'reject'; note?: string; confirmedApproval?: boolean },
  ): Promise<ScopeBaseline>;
  analyzeScopeChange(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      baselineId?: string;
      incomingText: string;
      sourceType: ScopeChangeSourceType;
      sourceId?: string;
      sourceLabel?: string;
      aiSemanticHints?: readonly AIScopeSemanticHint[];
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    dependencySnapshot: DependencyImpactSnapshot;
    warnings: string[];
  }>;
  reviewScopeProposals(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      decisions: readonly ScopeDecisionInput[];
      versionDescription?: string;
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    newVersion?: BriefVersion;
    dependencySnapshot: DependencyImpactSnapshot;
  }>;

  // P3: Specification Studio
  listSpecifications(userId: string, projectId: string): Promise<SpecificationDocument[]>;
  createSpecification(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      docType: SpecificationDocType;
      title?: string;
      sourceVersionId?: string;
      baselineId?: string;
    },
  ): Promise<SpecificationDocument>;
  updateSpecification(
    user: AuthenticatedUser,
    specId: string,
    patch: {
      title?: string;
      status?: 'draft' | 'approved';
      sections?: SpecificationDocument['sections'];
      userStories?: SpecificationDocument['userStories'];
      revisionSummary?: string;
    },
  ): Promise<SpecificationDocument>;
  deleteSpecification(user: AuthenticatedUser, specId: string): Promise<void>;

  // P4: Document Intelligence
  listDocuments(
    userId: string,
    projectId: string,
  ): Promise<{
    documents: ProjectDocument[];
    crossDocumentFindings: CrossDocumentFinding[];
    totalContradictions: number;
  }>;
  uploadDocument(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      documentId?: string;
      fileName: string;
      mimeType?: string;
      bytes: Uint8Array;
      ocrProvider?: PdfOcrProvider | null;
      ocrDpi?: number;
      ocrTimeoutMs?: number;
      ocrMaxPages?: number;
    },
  ): Promise<ProjectDocument>;
  deleteDocument(user: AuthenticatedUser, documentId: string): Promise<void>;

  // P5 & P6: Integrations, Search & Notifications
  listIntegrations(
    userId: string,
    projectId: string,
  ): Promise<{ connections: IntegrationConnection[]; issueLinks: ExternalIssueLink[] }>;
  connectIntegration(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      provider: IntegrationProvider;
      accountIdentity: string;
      externalResourceId: string;
      externalResourceLabel?: string;
      permissionScope?: string[];
      secretToken: string;
      notificationPrefs?: SlackNotificationPrefs;
    },
  ): Promise<IntegrationConnection>;
  revokeIntegration(user: AuthenticatedUser, integrationId: string): Promise<IntegrationConnection>;
  pushStoriesToIntegration(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      integrationId: string;
      specId: string;
      storyIds: string[];
      confirmedPush: boolean;
      fetchImpl?: typeof fetch;
    },
  ): Promise<{ createdLinks: ExternalIssueLink[]; skippedDuplicates: string[] }>;
  syncIntegrationStatuses(
    user: AuthenticatedUser,
    integrationId: string,
    fetchImpl?: typeof fetch,
  ): Promise<{ connection: IntegrationConnection; issueLinks: ExternalIssueLink[] }>;
  sendSlackUpdate(
    user: AuthenticatedUser,
    projectId: string,
    input: { eventTitle: string; summaryText: string; fetchImpl?: typeof fetch },
  ): Promise<void>;
  listNotifications(userId: string): Promise<WorkspaceNotification[]>;
  markNotificationRead(userId: string, notificationId: string): Promise<void>;
  globalSearch(userId: string, query: string): Promise<GlobalSearchResult[]>;
}

/**
 * Deterministic in-memory repository used strictly in Vitest integration & security tests.
 * Production serverless API handlers NEVER select this store silently when DB env is missing.
 */
export class InMemoryWorkspaceStore implements WorkspaceStore {
  public readonly profiles = new Map<string, UserProfile>();
  public readonly projects = new Map<string, Project>();
  public readonly members: ProjectMember[] = [];
  public readonly analyses = new Map<string, SavedAnalysis>();
  public readonly versions = new Map<string, BriefVersion>();
  public readonly shareLinks = new Map<string, ShareLink>();
  public readonly submissions = new Map<string, ClientSubmission>();
  public readonly approvals: ApprovalAuditRecord[] = [];
  public readonly activity: ActivityEvent[] = [];
  public readonly scopeBaselines = new Map<string, ScopeBaseline>();
  public readonly scopeProposals = new Map<string, ScopeChangeProposal>();
  public readonly scopeDependencySnapshots = new Map<string, DependencyImpactSnapshot>();
  public readonly specifications = new Map<string, SpecificationDocument>();
  public readonly documents = new Map<string, ProjectDocument>();
  public readonly integrations = new Map<string, IntegrationConnection>();
  private readonly integrationSecrets = new Map<string, string>();
  public readonly issueLinks = new Map<string, ExternalIssueLink>();
  public readonly notifications = new Map<string, WorkspaceNotification & { userId: string }>();

  private appendActivity(
    projectId: string,
    actor: string,
    eventType: ActivityEventType,
    options: {
      actorId?: string;
      entityId?: string;
      metadata?: Record<string, string | number | boolean>;
    } = {},
  ): void {
    this.activity.push({
      id: `act-${randomUUID()}`,
      projectId,
      actor,
      actorId: options.actorId,
      eventType,
      entityId: options.entityId,
      metadata: options.metadata ?? {},
      createdAt: new Date().toISOString(),
    });
  }

  private assertAccess(userId: string, projectId: string, requireWrite = false): Project {
    const project = this.projects.get(projectId);
    if (!project) {
      throw new StoreError('NOT_FOUND', 'Project not found.', 404);
    }
    const callerIsDemo = this.profiles.get(userId)?.isDemo === true;
    if (Boolean(project.isDemo) !== callerIsDemo) {
      throw new StoreError(
        'FORBIDDEN',
        'Demo and production workspaces are strictly isolated.',
        403,
      );
    }
    const membership = this.members.find((m) => m.projectId === projectId && m.userId === userId);
    const isOwner = project.ownerId === userId;
    if (!isOwner && !membership) {
      throw new StoreError('FORBIDDEN', 'You do not have permission to access this project.', 403);
    }
    if (requireWrite && !isOwner && membership?.role === 'viewer') {
      throw new StoreError('FORBIDDEN', 'Viewers cannot modify this project.', 403);
    }
    return project;
  }

  async getOrCreateProfile(user: AuthenticatedUser): Promise<UserProfile> {
    const existing = this.profiles.get(user.id);
    if (existing) return existing;
    const now = new Date().toISOString();
    const profile: UserProfile = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      ...(user.isDemo ? { isDemo: true } : {}),
      ...(user.demoPersona ? { demoPersona: user.demoPersona } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.profiles.set(user.id, profile);
    return profile;
  }

  async updateProfile(
    userId: string,
    patch: { displayName?: string; avatarUrl?: string | null },
  ): Promise<UserProfile> {
    const profile = this.profiles.get(userId);
    if (!profile) {
      throw new StoreError('NOT_FOUND', 'User profile not found.', 404);
    }
    const updated: UserProfile = {
      ...profile,
      displayName: patch.displayName ?? profile.displayName,
      avatarUrl: patch.avatarUrl === null ? undefined : (patch.avatarUrl ?? profile.avatarUrl),
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(userId, updated);
    return updated;
  }

  async deleteAccount(userId: string): Promise<void> {
    const ownedProjectIds = Array.from(this.projects.values())
      .filter((p) => p.ownerId === userId)
      .map((p) => p.id);

    for (const pid of ownedProjectIds) {
      this.projects.delete(pid);
      for (const [aid, a] of this.analyses.entries()) {
        if (a.projectId === pid) this.analyses.delete(aid);
      }
      for (const [vid, v] of this.versions.entries()) {
        if (v.projectId === pid) this.versions.delete(vid);
      }
      for (const [sid, s] of this.shareLinks.entries()) {
        if (s.projectId === pid) this.shareLinks.delete(sid);
      }
      for (const [rid, r] of this.submissions.entries()) {
        if (r.projectId === pid) this.submissions.delete(rid);
      }
    }
    this.profiles.delete(userId);
  }

  async listProjects(
    userId: string,
    filters: {
      status?: ProjectStatus | 'recent';
      search?: string;
      sort?: 'updated' | 'created' | 'name';
    } = {},
  ): Promise<Project[]> {
    const callerIsDemo = this.profiles.get(userId)?.isDemo === true;
    const memberProjectIds = new Set(
      this.members.filter((m) => m.userId === userId).map((m) => m.projectId),
    );
    let list = Array.from(this.projects.values()).filter(
      (p) =>
        (p.ownerId === userId || memberProjectIds.has(p.id)) && Boolean(p.isDemo) === callerIsDemo,
    );

    if (filters.status && filters.status !== 'recent') {
      list = list.filter((p) => p.status === filters.status);
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.clientName ?? '').toLowerCase().includes(q),
      );
    }

    const sortBy = filters.sort ?? 'updated';
    list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'created') return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    if (filters.status === 'recent') {
      return list.slice(0, 6);
    }
    return list;
  }

  async getProjectWorkspace(userId: string, projectId: string): Promise<ProjectWorkspaceDetail> {
    const project = this.assertAccess(userId, projectId, false);
    return {
      project,
      analyses: Array.from(this.analyses.values())
        .filter((a) => a.projectId === projectId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      versions: await this.listVersions(userId, projectId),
      shareLinks: await this.listShareLinks(userId, projectId),
      submissions: Array.from(this.submissions.values())
        .filter((s) => s.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      activityEvents: await this.listActivity(userId, projectId),
    };
  }

  async createProject(
    user: AuthenticatedUser,
    input: {
      name: string;
      description: string;
      projectType: ProjectType;
      clientName?: string;
      status: ProjectStatus;
    },
  ): Promise<Project> {
    await this.getOrCreateProfile(user);
    const now = new Date().toISOString();
    const project: Project = {
      id: `proj-${randomUUID()}`,
      ownerId: user.id,
      name: input.name,
      description: input.description,
      projectType: input.projectType,
      clientName: input.clientName || undefined,
      status: input.status,
      ...(user.isDemo ? { isDemo: true } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.projects.set(project.id, project);
    this.members.push({
      projectId: project.id,
      userId: user.id,
      role: 'owner',
      joinedAt: now,
    });
    this.appendActivity(project.id, user.displayName, 'project_created', {
      actorId: user.id,
      entityId: project.id,
      metadata: { projectType: project.projectType, status: project.status },
    });
    return project;
  }

  async updateProject(
    user: AuthenticatedUser,
    projectId: string,
    patch: {
      name?: string;
      description?: string;
      projectType?: ProjectType;
      clientName?: string | null;
      status?: ProjectStatus;
    },
  ): Promise<Project> {
    const existing = this.assertAccess(user.id, projectId, true);
    const now = new Date().toISOString();
    const updated: Project = {
      ...existing,
      name: patch.name ?? existing.name,
      description: patch.description ?? existing.description,
      projectType: patch.projectType ?? existing.projectType,
      clientName: patch.clientName === null ? undefined : (patch.clientName ?? existing.clientName),
      status: patch.status ?? existing.status,
      updatedAt: now,
    };
    this.projects.set(projectId, updated);
    this.appendActivity(
      projectId,
      user.displayName,
      patch.status === 'archived' ? 'project_archived' : 'project_updated',
      { actorId: user.id, entityId: projectId, metadata: { status: updated.status } },
    );
    return updated;
  }

  async duplicateProject(user: AuthenticatedUser, projectId: string): Promise<Project> {
    const source = this.assertAccess(user.id, projectId, false);
    const cloned = await this.createProject(user, {
      name: `${source.name} (Copy)`,
      description: source.description,
      projectType: source.projectType,
      clientName: source.clientName,
      status: 'draft',
    });

    for (const analysis of this.analyses.values()) {
      if (analysis.projectId === projectId) {
        await this.saveAnalysis(user, cloned.id, {
          title: `${analysis.title} (Copy)`,
          result: analysis.result,
          editableBrief: analysis.editableBrief,
        });
      }
    }

    this.appendActivity(cloned.id, user.displayName, 'project_duplicated', {
      actorId: user.id,
      entityId: cloned.id,
      metadata: { sourceProjectId: projectId },
    });
    return cloned;
  }

  async deleteProject(user: AuthenticatedUser, projectId: string): Promise<void> {
    const existing = this.assertAccess(user.id, projectId, true);
    if (existing.ownerId !== user.id) {
      throw new StoreError('FORBIDDEN', 'Only the project owner can delete a project.', 403);
    }
    this.projects.delete(projectId);
    for (const [id, a] of this.analyses.entries())
      if (a.projectId === projectId) this.analyses.delete(id);
    for (const [id, v] of this.versions.entries())
      if (v.projectId === projectId) this.versions.delete(id);
    for (const [id, s] of this.shareLinks.entries())
      if (s.projectId === projectId) this.shareLinks.delete(id);
    for (const [id, r] of this.submissions.entries())
      if (r.projectId === projectId) this.submissions.delete(id);
  }

  async saveAnalysis(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      title: string;
      result: AnalysisResult;
      editableBrief?: ProjectBrief;
    },
  ): Promise<SavedAnalysis> {
    const project = this.assertAccess(user.id, projectId, true);
    const now = new Date().toISOString();
    const saved: SavedAnalysis = {
      id: `ana-${randomUUID()}`,
      projectId,
      createdBy: user.id,
      title: input.title,
      originalText: input.result.originalText,
      projectType: input.result.projectType,
      mode: input.result.mode,
      reviewLevel: input.result.reviewLevel,
      result: input.result,
      editableBrief: input.editableBrief ?? input.result.brief,
      createdAt: now,
      updatedAt: now,
    };
    this.analyses.set(saved.id, saved);
    this.projects.set(projectId, { ...project, updatedAt: now });
    this.appendActivity(projectId, user.displayName, 'analysis_completed', {
      actorId: user.id,
      entityId: saved.id,
      metadata: { requirementCount: saved.result.requirements.length },
    });
    return saved;
  }

  async getAnalysis(userId: string, analysisId: string): Promise<SavedAnalysis> {
    const analysis = this.analyses.get(analysisId);
    if (!analysis) {
      throw new StoreError('NOT_FOUND', 'Analysis not found.', 404);
    }
    this.assertAccess(userId, analysis.projectId, false);
    return analysis;
  }

  async updateAnalysis(
    user: AuthenticatedUser,
    analysisId: string,
    patch: {
      title?: string;
      editableBrief?: ProjectBrief;
      result?: AnalysisResult;
      activityType?: ActivityEventType;
      entityId?: string;
    },
  ): Promise<SavedAnalysis> {
    const existing = this.analyses.get(analysisId);
    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Analysis not found.', 404);
    }
    const project = this.assertAccess(user.id, existing.projectId, true);
    const now = new Date().toISOString();

    // Preserve immutable originalText verbatim even when brief/requirements change
    const nextResult = patch.result
      ? { ...patch.result, originalText: existing.originalText }
      : existing.result;

    const updated: SavedAnalysis = {
      ...existing,
      title: patch.title ?? existing.title,
      editableBrief: patch.editableBrief ?? existing.editableBrief,
      result: nextResult,
      updatedAt: now,
    };
    this.analyses.set(analysisId, updated);
    this.projects.set(project.id, { ...project, updatedAt: now });

    if (patch.activityType) {
      this.appendActivity(project.id, user.displayName, patch.activityType, {
        actorId: user.id,
        entityId: patch.entityId ?? analysisId,
      });
    }
    return updated;
  }

  async duplicateAnalysis(user: AuthenticatedUser, analysisId: string): Promise<SavedAnalysis> {
    const existing = await this.getAnalysis(user.id, analysisId);
    return this.saveAnalysis(user, existing.projectId, {
      title: `${existing.title} (Copy)`,
      result: existing.result,
      editableBrief: existing.editableBrief,
    });
  }

  async deleteAnalysis(user: AuthenticatedUser, analysisId: string): Promise<void> {
    const existing = await this.getAnalysis(user.id, analysisId);
    this.assertAccess(user.id, existing.projectId, true);
    this.analyses.delete(analysisId);
    this.appendActivity(existing.projectId, user.displayName, 'analysis_deleted', {
      actorId: user.id,
      entityId: analysisId,
    });
  }

  async listVersions(userId: string, projectId: string): Promise<BriefVersion[]> {
    this.assertAccess(userId, projectId, false);
    return Array.from(this.versions.values())
      .filter((v) => v.projectId === projectId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }

  async createVersion(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      analysisId?: string;
      parentVersionId?: string;
      description: string;
      approvalStatus?: BriefVersionStatus;
      briefSnapshot: ProjectBrief;
      requirementSnapshot: Requirement[];
      missingSnapshot: MissingDecision[];
      conflictSnapshot: ContradictionFinding[];
    },
  ): Promise<BriefVersion> {
    const project = this.assertAccess(user.id, projectId, true);
    const existingVersions = await this.listVersions(user.id, projectId);
    const nextNumber =
      existingVersions.length > 0
        ? Math.max(...existingVersions.map((v) => v.versionNumber)) + 1
        : 1;

    const now = new Date().toISOString();
    const versionId = `ver-${randomUUID()}`;
    const baseline =
      (input.parentVersionId
        ? existingVersions.find((v) => v.id === input.parentVersionId)
        : existingVersions[0]) ?? null;

    const draftVersion: BriefVersion = {
      id: versionId,
      projectId,
      analysisId: input.analysisId,
      parentVersionId: input.parentVersionId ?? baseline?.id,
      versionNumber: nextNumber,
      authorId: user.id,
      authorName: user.displayName,
      description: input.description,
      changeSummary: 'Initial version snapshot',
      approvalStatus: input.approvalStatus ?? 'draft',
      briefSnapshot: structuredClone(input.briefSnapshot),
      requirementSnapshot: structuredClone(input.requirementSnapshot),
      missingSnapshot: structuredClone(input.missingSnapshot),
      conflictSnapshot: structuredClone(input.conflictSnapshot),
      createdAt: now,
    };

    if (baseline) {
      const diff = compareBriefVersions(baseline, draftVersion);
      draftVersion.changeSummary = formatDiffSummary(diff);
    }

    this.versions.set(versionId, draftVersion);
    this.projects.set(projectId, { ...project, updatedAt: now });
    this.appendActivity(projectId, user.displayName, 'brief_version_created', {
      actorId: user.id,
      entityId: versionId,
      metadata: { versionNumber: nextNumber, approvalStatus: draftVersion.approvalStatus },
    });

    return draftVersion;
  }

  async listShareLinks(userId: string, projectId: string): Promise<ShareLink[]> {
    this.assertAccess(userId, projectId, false);
    return Array.from(this.shareLinks.values())
      .filter((s) => s.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createShareLink(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      analysisId?: string;
      label: string;
      expiresInDays: number;
      permissions: SharePermissions;
    },
  ): Promise<{ link: ShareLink; rawToken: string }> {
    this.assertAccess(user.id, projectId, true);
    const rawToken = generateShareToken();
    const tokenHash = hashShareToken(rawToken);
    const now = Date.now();
    const expiresAt = new Date(now + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString();

    const link: ShareLink = {
      id: `lnk-${randomUUID()}`,
      projectId,
      analysisId: input.analysisId,
      createdBy: user.id,
      label: input.label,
      tokenHash,
      permissions: input.permissions,
      expiresAt,
      createdAt: new Date(now).toISOString(),
    };

    this.shareLinks.set(link.id, link);
    this.appendActivity(projectId, user.displayName, 'share_link_generated', {
      actorId: user.id,
      entityId: link.id,
      metadata: {
        answerQuestions: input.permissions.answerQuestions,
        approveRequirements: input.permissions.approveRequirements,
      },
    });
    return { link, rawToken };
  }

  async revokeShareLink(user: AuthenticatedUser, linkId: string): Promise<ShareLink> {
    const link = this.shareLinks.get(linkId);
    if (!link) {
      throw new StoreError('NOT_FOUND', 'Share link not found.', 404);
    }
    this.assertAccess(user.id, link.projectId, true);
    const revoked: ShareLink = {
      ...link,
      revokedAt: new Date().toISOString(),
    };
    this.shareLinks.set(linkId, revoked);
    this.appendActivity(link.projectId, user.displayName, 'share_link_revoked', {
      actorId: user.id,
      entityId: link.id,
    });
    return revoked;
  }

  private resolveActiveLink(rawToken: string): {
    link: ShareLink;
    project: Project;
    analysis?: SavedAnalysis;
    latestVersion?: BriefVersion;
  } {
    const hash = hashShareToken(rawToken);
    const link = Array.from(this.shareLinks.values()).find((l) => l.tokenHash === hash);
    if (!link) {
      throw new StoreError('NOT_FOUND', 'Share link is invalid or does not exist.', 404);
    }
    if (link.revokedAt) {
      throw new StoreError('TOKEN_REVOKED', 'This client share link has been revoked.', 403);
    }
    if (new Date(link.expiresAt).getTime() <= Date.now()) {
      throw new StoreError('TOKEN_EXPIRED', 'This client share link has expired.', 410);
    }

    const project = this.projects.get(link.projectId);
    if (!project) {
      throw new StoreError('NOT_FOUND', 'Associated project no longer exists.', 404);
    }

    const projectAnalyses = Array.from(this.analyses.values())
      .filter((a) => a.projectId === project.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const analysis =
      (link.analysisId
        ? projectAnalyses.find((a) => a.id === link.analysisId)
        : projectAnalyses[0]) ?? undefined;

    const latestVersion = Array.from(this.versions.values())
      .filter((v) => v.projectId === project.id)
      .sort((a, b) => b.versionNumber - a.versionNumber)[0];

    return { link, project, analysis, latestVersion };
  }

  async getPortalByToken(rawToken: string): Promise<ClientPortalView> {
    const { link, project, analysis, latestVersion } = this.resolveActiveLink(rawToken);
    this.shareLinks.set(link.id, { ...link, lastAccessedAt: new Date().toISOString() });

    const reqs = latestVersion?.requirementSnapshot ?? analysis?.result.requirements ?? [];
    const missing = latestVersion?.missingSnapshot ?? analysis?.result.missingDecisions ?? [];
    const questions = analysis?.result.questions ?? [];
    const briefSummary =
      latestVersion?.briefSnapshot.summary ??
      analysis?.editableBrief.summary ??
      project.description;

    const submissionsCount = Array.from(this.submissions.values()).filter(
      (s) => s.projectId === project.id,
    ).length;

    return {
      projectId: project.id,
      projectName: project.name,
      projectDescription: project.description,
      projectType: project.projectType,
      permissions: link.permissions,
      expiresAt: link.expiresAt,
      briefSummary: briefSummary || 'Scope review in progress.',
      confirmedRequirements: reqs
        .filter(
          (r) =>
            r.classification === 'Confirmed' && r.approvalStatus !== 'Rejected' && r.sourceQuote,
        )
        .map((r) => ({
          id: r.id,
          category: r.category,
          label: r.label,
          sourceQuote: r.sourceQuote!,
          approvalStatus: r.approvalStatus,
        })),
      unresolvedDecisions: missing.map((m) => ({
        id: m.id,
        category: m.category,
        label: m.label,
      })),
      questions: questions.map((q) => ({
        id: q.id,
        question: q.question,
        priority: q.priority,
      })),
      previousSubmissionsCount: submissionsCount,
    };
  }

  async submitPortalResponse(
    rawToken: string,
    input: {
      responderName: string;
      answers: ClientSubmission['answers'];
      additionalNotes: string;
      requirementDecisions: ClientSubmission['requirementDecisions'];
    },
  ): Promise<ClientSubmission> {
    const { link, project, analysis, latestVersion } = this.resolveActiveLink(rawToken);

    if (
      link.permissions.readOnly &&
      !link.permissions.answerQuestions &&
      !link.permissions.approveRequirements
    ) {
      throw new StoreError(
        'FORBIDDEN',
        'This share link is read-only and does not accept submissions.',
        403,
      );
    }

    const sanitizedAnswers = link.permissions.answerQuestions ? input.answers : [];
    const sanitizedNotes = link.permissions.answerQuestions ? input.additionalNotes : '';
    const sanitizedDecisions = link.permissions.approveRequirements
      ? input.requirementDecisions
      : [];

    const existingReqs = latestVersion?.requirementSnapshot ?? analysis?.result.requirements ?? [];
    const existingMissing =
      latestVersion?.missingSnapshot ?? analysis?.result.missingDecisions ?? [];

    const proposals = buildClientSubmissionProposals(
      {
        answers: sanitizedAnswers,
        additionalNotes: sanitizedNotes,
        requirementDecisions: sanitizedDecisions,
      },
      project.projectType,
      existingReqs,
      existingMissing,
    );

    const submission: ClientSubmission = {
      id: `sub-${randomUUID()}`,
      projectId: project.id,
      analysisId: analysis?.id,
      shareLinkId: link.id,
      responderName: input.responderName,
      answers: sanitizedAnswers,
      additionalNotes: sanitizedNotes,
      requirementDecisions: sanitizedDecisions,
      proposals,
      status: 'pending_review',
      createdAt: new Date().toISOString(),
    };

    this.submissions.set(submission.id, submission);
    this.appendActivity(project.id, input.responderName, 'client_response_received', {
      entityId: submission.id,
      metadata: {
        proposalCount: proposals.length,
        answerCount: sanitizedAnswers.filter((a) => a.answer.trim()).length,
      },
    });
    return submission;
  }

  async reviewSubmission(
    user: AuthenticatedUser,
    submissionId: string,
    decisions: ReadonlyArray<{
      proposalId: string;
      decision: 'approved' | 'rejected';
      note?: string;
    }>,
    versionDescription?: string,
  ): Promise<{
    submission: ClientSubmission;
    updatedAnalysis?: SavedAnalysis;
    newVersion?: BriefVersion;
  }> {
    const submission = this.submissions.get(submissionId);
    if (!submission) {
      throw new StoreError('NOT_FOUND', 'Client submission not found.', 404);
    }
    const project = this.assertAccess(user.id, submission.projectId, true);

    const analyses = Array.from(this.analyses.values())
      .filter((a) => a.projectId === project.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const targetAnalysis =
      (submission.analysisId
        ? analyses.find((a) => a.id === submission.analysisId)
        : analyses[0]) ?? undefined;

    const currentReqs = targetAnalysis?.result.requirements ?? [];
    const currentMissing = targetAnalysis?.result.missingDecisions ?? [];

    const applied = applyReviewedSubmissionProposals(
      currentReqs,
      currentMissing,
      submission.proposals,
      decisions,
    );

    const now = new Date().toISOString();
    for (const d of decisions) {
      this.approvals.push({
        id: `app-${randomUUID()}`,
        projectId: project.id,
        analysisId: targetAnalysis?.id,
        clientResponseId: submission.id,
        targetType: 'reply_proposal',
        targetId: d.proposalId,
        decision: d.decision,
        note: d.note,
        decidedBy: user.id,
        decidedAt: now,
      });
    }

    const pendingRemaining = applied.updatedProposals.some((p) => p.reviewStatus === 'pending');
    const nextStatus: ClientSubmissionStatus = pendingRemaining
      ? applied.appliedCount > 0 || applied.rejectedCount > 0
        ? 'partially_reviewed'
        : submission.status
      : 'completed';

    const updatedSubmission: ClientSubmission = {
      ...submission,
      proposals: applied.updatedProposals,
      status: nextStatus,
      reviewedAt: now,
    };
    this.submissions.set(submissionId, updatedSubmission);

    let updatedAnalysis: SavedAnalysis | undefined;
    let newVersion: BriefVersion | undefined;

    if (targetAnalysis) {
      const rebuiltBrief = buildBriefFromAnalysis(
        targetAnalysis.projectType,
        applied.requirements,
        applied.missingDecisions,
      );
      const nextResult: AnalysisResult = {
        ...targetAnalysis.result,
        requirements: applied.requirements,
        missingDecisions: applied.missingDecisions,
        brief: rebuiltBrief,
      };
      updatedAnalysis = await this.updateAnalysis(user, targetAnalysis.id, {
        editableBrief: rebuiltBrief,
        result: nextResult,
      });

      if (applied.appliedCount > 0) {
        newVersion = await this.createVersion(user, project.id, {
          analysisId: targetAnalysis.id,
          description:
            versionDescription?.trim() ||
            `Merged ${applied.appliedCount} approved change(s) from ${submission.responderName}`,
          approvalStatus: 'approved',
          briefSnapshot: rebuiltBrief,
          requirementSnapshot: applied.requirements,
          missingSnapshot: applied.missingDecisions,
          conflictSnapshot: targetAnalysis.result.conflicts ?? [],
        });
      }
    }

    this.appendActivity(project.id, user.displayName, 'client_change_reviewed', {
      actorId: user.id,
      entityId: submission.id,
      metadata: {
        approved: applied.appliedCount,
        rejected: applied.rejectedCount,
      },
    });

    return {
      submission: updatedSubmission,
      updatedAnalysis,
      newVersion,
    };
  }

  async listActivity(userId: string, projectId?: string): Promise<ActivityEvent[]> {
    if (projectId) {
      this.assertAccess(userId, projectId, false);
      return this.activity
        .filter((e) => e.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const accessibleProjects = await this.listProjects(userId);
    const ids = new Set(accessibleProjects.map((p) => p.id));
    return this.activity
      .filter((e) => ids.has(e.projectId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
  }

  async listScopeState(userId: string, projectId: string): Promise<ScopeStateBundle> {
    const project = this.assertAccess(userId, projectId, false);
    const baselines = Array.from(this.scopeBaselines.values()).filter(
      (b) => b.projectId === projectId,
    );
    const proposals = Array.from(this.scopeProposals.values()).filter(
      (p) => p.projectId === projectId,
    );
    const latestSnap =
      Array.from(this.scopeDependencySnapshots.values())
        .filter((s) => s.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;

    const scopeApprovals = this.approvals.filter(
      (a) =>
        a.projectId === projectId &&
        (a.targetType === 'scope_baseline' || a.targetType === 'scope_proposal'),
    );

    return assembleScopeStateBundle({
      project,
      baselines,
      proposals,
      dependencySnapshot: latestSnap,
      approvalHistory: scopeApprovals,
    });
  }

  async createScopeBaseline(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      sourceVersionId: string;
      name: string;
      scopeInclusions?: string[];
      scopeExclusions?: string[];
      approveImmediately?: boolean;
      confirmedApproval?: boolean;
    },
  ): Promise<ScopeBaseline> {
    const project = this.assertAccess(user.id, projectId, true);
    const version = this.versions.get(input.sourceVersionId);
    if (!version || version.projectId !== project.id) {
      throw new StoreError('NOT_FOUND', 'Source brief version not found for this project.', 404);
    }

    const draft = buildScopeBaselineDraft({
      projectId: project.id,
      sourceVersion: version,
      name: input.name,
      createdBy: user.id,
      createdByName: user.displayName,
      scopeInclusions: input.scopeInclusions,
      scopeExclusions: input.scopeExclusions,
      status: input.approveImmediately ? 'pending_approval' : 'draft',
    });

    this.scopeBaselines.set(draft.id, draft);
    this.appendActivity(project.id, user.displayName, 'scope_baseline_created', {
      actorId: user.id,
      entityId: draft.id,
      metadata: {
        versionNumber: version.versionNumber,
        approvedCount: draft.approvedRequirements.length,
      },
    });

    if (input.approveImmediately) {
      return this.reviewScopeBaseline(user, draft.id, {
        action: 'approve',
        confirmedApproval: input.confirmedApproval,
      });
    }

    return draft;
  }

  async reviewScopeBaseline(
    user: AuthenticatedUser,
    baselineId: string,
    input: { action: 'approve' | 'reject'; note?: string; confirmedApproval?: boolean },
  ): Promise<ScopeBaseline> {
    const baseline = this.scopeBaselines.get(baselineId);
    if (!baseline) {
      throw new StoreError('NOT_FOUND', 'Scope baseline not found.', 404);
    }
    this.assertAccess(user.id, baseline.projectId, true);

    const now = new Date().toISOString();

    if (input.action === 'reject') {
      if (baseline.status === 'approved' || baseline.status === 'superseded') {
        throw new StoreError(
          'CONFLICT',
          `Cannot reject a baseline that is already ${baseline.status}.`,
          409,
        );
      }
      const rejected: ScopeBaseline = {
        ...baseline,
        status: 'rejected',
        rejectionReason: input.note?.trim() || 'Rejected by project owner.',
      };
      this.scopeBaselines.set(rejected.id, rejected);
      this.approvals.push({
        id: `apr-${randomUUID()}`,
        projectId: baseline.projectId,
        targetType: 'scope_baseline',
        targetId: baseline.id,
        decision: 'rejected',
        note: rejected.rejectionReason,
        decidedBy: user.id,
        decidedAt: now,
      });
      this.appendActivity(baseline.projectId, user.displayName, 'scope_baseline_rejected', {
        actorId: user.id,
        entityId: baseline.id,
      });
      return rejected;
    }

    if (!input.confirmedApproval) {
      throw new StoreError(
        'BAD_REQUEST',
        'Explicit confirmation is required before approving a scope baseline.',
        400,
      );
    }

    const sourceVersion = this.versions.get(baseline.sourceVersionId);
    const check = validateBaselineForApproval(baseline, sourceVersion);
    if (!check.ok) {
      throw new StoreError('CONFLICT', check.reason, 409);
    }

    // Supersede any existing approved baseline
    for (const [id, existing] of this.scopeBaselines.entries()) {
      if (existing.projectId === baseline.projectId && existing.status === 'approved') {
        this.scopeBaselines.set(id, {
          ...existing,
          status: 'superseded',
          supersededAt: now,
          supersededByBaselineId: baseline.id,
        });
        this.appendActivity(baseline.projectId, user.displayName, 'scope_baseline_superseded', {
          actorId: user.id,
          entityId: id,
          metadata: { supersededBy: baseline.id },
        });
      }
    }

    const approved: ScopeBaseline = {
      ...baseline,
      status: 'approved',
      approvedAt: now,
      approvedBy: user.id,
    };
    this.scopeBaselines.set(approved.id, approved);
    this.approvals.push({
      id: `apr-${randomUUID()}`,
      projectId: baseline.projectId,
      targetType: 'scope_baseline',
      targetId: baseline.id,
      decision: 'approved',
      note: input.note?.trim(),
      decidedBy: user.id,
      decidedAt: now,
    });
    this.appendActivity(baseline.projectId, user.displayName, 'scope_baseline_approved', {
      actorId: user.id,
      entityId: approved.id,
      metadata: { sourceVersion: approved.sourceVersionNumber },
    });
    return approved;
  }

  async analyzeScopeChange(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      baselineId?: string;
      incomingText: string;
      sourceType: ScopeChangeSourceType;
      sourceId?: string;
      sourceLabel?: string;
      aiSemanticHints?: readonly AIScopeSemanticHint[];
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    dependencySnapshot: DependencyImpactSnapshot;
    warnings: string[];
  }> {
    const project = this.assertAccess(user.id, projectId, true);
    const projectBaselines = Array.from(this.scopeBaselines.values()).filter(
      (b) => b.projectId === project.id,
    );
    const targetBaseline = input.baselineId
      ? projectBaselines.find((b) => b.id === input.baselineId)
      : projectBaselines.find((b) => b.status === 'approved');

    if (!targetBaseline) {
      throw new StoreError(
        'BAD_REQUEST',
        'An approved scope baseline is required before analyzing incoming scope changes.',
        400,
      );
    }

    const detected = detectScopeChanges({
      projectId: project.id,
      baseline: targetBaseline,
      incomingText: input.incomingText,
      projectType: project.projectType,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      sourceLabel: input.sourceLabel,
      aiSemanticHints: input.aiSemanticHints,
    });

    for (const proposal of detected.proposals) {
      this.scopeProposals.set(proposal.id, proposal);
    }

    const allProjectProposals = Array.from(this.scopeProposals.values()).filter(
      (p) => p.projectId === project.id && p.baselineId === targetBaseline.id,
    );
    const dependencySnapshot = buildDependencyImpactSnapshot({
      projectId: project.id,
      baseline: targetBaseline,
      proposals: allProjectProposals,
    });
    this.scopeDependencySnapshots.set(dependencySnapshot.id, dependencySnapshot);

    this.appendActivity(project.id, user.displayName, 'scope_change_analyzed', {
      actorId: user.id,
      entityId: targetBaseline.id,
      metadata: {
        proposals: detected.proposals.length,
        sourceType: input.sourceType,
      },
    });

    return {
      proposals: detected.proposals,
      dependencySnapshot,
      warnings: detected.warnings,
    };
  }

  async reviewScopeProposals(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      decisions: readonly ScopeDecisionInput[];
      versionDescription?: string;
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    newVersion?: BriefVersion;
    dependencySnapshot: DependencyImpactSnapshot;
  }> {
    const project = this.assertAccess(user.id, projectId, true);
    const activeBaseline = Array.from(this.scopeBaselines.values()).find(
      (b) => b.projectId === project.id && b.status === 'approved',
    );
    if (!activeBaseline) {
      throw new StoreError(
        'BAD_REQUEST',
        'No active approved baseline found for this project.',
        400,
      );
    }

    const versions = await this.listVersions(user.id, project.id);
    const latestVersion = versions[0] ?? this.versions.get(activeBaseline.sourceVersionId);
    if (!latestVersion) {
      throw new StoreError('NOT_FOUND', 'Base brief version not found.', 404);
    }

    const currentProposals = Array.from(this.scopeProposals.values()).filter(
      (p) => p.projectId === project.id,
    );

    let reviewOutcome;
    try {
      reviewOutcome = computeScopeProposalReview({
        projectId: project.id,
        baseline: activeBaseline,
        baseVersion: latestVersion,
        currentProposals,
        decisions: input.decisions,
        actorId: user.id,
        actorName: user.displayName,
      });
    } catch (err) {
      if (err instanceof ConflictApprovalBlockedError) {
        throw new StoreError('CONFLICT', err.message, 409);
      }
      throw err;
    }

    if (!reviewOutcome.ok) {
      throw new StoreError(reviewOutcome.code, reviewOutcome.message, reviewOutcome.status);
    }

    for (const updated of reviewOutcome.updatedProposals) {
      this.scopeProposals.set(updated.id, updated);
    }
    this.approvals.push(...reviewOutcome.auditRecords);

    let newVersion: BriefVersion | undefined;
    if (reviewOutcome.appliedCount > 0) {
      newVersion = await this.createVersion(user, project.id, {
        analysisId: latestVersion.analysisId,
        parentVersionId: latestVersion.id,
        description:
          input.versionDescription?.trim() ||
          `Scope review: applied ${reviewOutcome.appliedCount} approved change(s)`,
        approvalStatus: 'approved',
        briefSnapshot: reviewOutcome.nextBrief,
        requirementSnapshot: reviewOutcome.nextRequirements,
        missingSnapshot: reviewOutcome.nextMissingDecisions,
        conflictSnapshot: reviewOutcome.nextConflicts,
      });
    }

    const activeProps = reviewOutcome.updatedProposals.filter(
      (p) => p.baselineId === activeBaseline.id,
    );
    const dependencySnapshot = buildDependencyImpactSnapshot({
      projectId: project.id,
      baseline: activeBaseline,
      proposals: activeProps,
    });
    this.scopeDependencySnapshots.set(dependencySnapshot.id, dependencySnapshot);

    this.appendActivity(project.id, user.displayName, 'scope_proposal_reviewed', {
      actorId: user.id,
      entityId: newVersion?.id ?? activeBaseline.id,
      metadata: {
        approved: reviewOutcome.appliedCount,
        rejected: reviewOutcome.rejectedCount,
        clarification: reviewOutcome.clarificationCount,
      },
    });

    return {
      proposals: reviewOutcome.updatedProposals,
      newVersion,
      dependencySnapshot,
    };
  }

  private addNotification(
    userId: string,
    projectId: string | undefined,
    category: NotificationCategory,
    title: string,
    message: string,
    dedupKey: string,
  ): void {
    for (const existing of this.notifications.values()) {
      if (existing.userId === userId && existing.dedupKey === dedupKey) {
        return;
      }
    }
    const id = `notif-${randomUUID()}`;
    this.notifications.set(id, {
      id,
      userId,
      projectId,
      category,
      title,
      message,
      read: false,
      dedupKey,
      createdAt: new Date().toISOString(),
    });
  }

  async listSpecifications(userId: string, projectId: string): Promise<SpecificationDocument[]> {
    this.assertAccess(userId, projectId, false);
    return Array.from(this.specifications.values())
      .filter((s) => s.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async createSpecification(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      docType: SpecificationDocType;
      title?: string;
      sourceVersionId?: string;
      baselineId?: string;
    },
  ): Promise<SpecificationDocument> {
    const project = this.assertAccess(user.id, projectId, true);
    const versions = await this.listVersions(user.id, projectId);
    const version = input.sourceVersionId
      ? versions.find((v) => v.id === input.sourceVersionId)
      : versions[0];
    const baseline = input.baselineId
      ? this.scopeBaselines.get(input.baselineId)
      : Array.from(this.scopeBaselines.values()).find(
          (b) => b.projectId === projectId && b.status === 'approved',
        );
    const latestAnalysis = Array.from(this.analyses.values())
      .filter((a) => a.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

    const spec = generateSpecificationDocument({
      project,
      docType: input.docType,
      title: input.title,
      version: version ?? null,
      baseline: baseline ?? null,
      requirements: latestAnalysis?.result.requirements,
      missingDecisions: latestAnalysis?.result.missingDecisions,
      questions: latestAnalysis?.result.questions,
      createdBy: user.id,
    });

    this.specifications.set(spec.id, spec);
    this.appendActivity(projectId, user.displayName, 'specification_generated', {
      actorId: user.id,
      entityId: spec.id,
      metadata: { docType: spec.docType },
    });
    return spec;
  }

  async updateSpecification(
    user: AuthenticatedUser,
    specId: string,
    patch: {
      title?: string;
      status?: 'draft' | 'approved';
      sections?: SpecificationDocument['sections'];
      userStories?: SpecificationDocument['userStories'];
      revisionSummary?: string;
    },
  ): Promise<SpecificationDocument> {
    const existing = this.specifications.get(specId);
    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Specification not found.', 404);
    }
    this.assertAccess(user.id, existing.projectId, true);

    const now = new Date().toISOString();
    const nextVersionNumber = existing.versionNumber + 1;
    const nextSections = patch.sections ?? existing.sections;
    const nextStories = patch.userStories ?? existing.userStories;
    const updated: SpecificationDocument = {
      ...existing,
      title: patch.title?.trim() || existing.title,
      status: patch.status ?? existing.status,
      versionNumber: nextVersionNumber,
      sections: nextSections,
      userStories: nextStories,
      revisions: [
        ...existing.revisions,
        {
          versionNumber: nextVersionNumber,
          summary: patch.revisionSummary?.trim() || `Saved revision v${nextVersionNumber}`,
          sections: nextSections,
          userStories: nextStories,
          createdBy: user.id,
          createdAt: now,
        },
      ],
      updatedAt: now,
    };

    this.specifications.set(specId, updated);
    this.appendActivity(existing.projectId, user.displayName, 'specification_updated', {
      actorId: user.id,
      entityId: updated.id,
      metadata: { versionNumber: updated.versionNumber },
    });
    return updated;
  }

  async deleteSpecification(user: AuthenticatedUser, specId: string): Promise<void> {
    const existing = this.specifications.get(specId);
    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Specification not found.', 404);
    }
    this.assertAccess(user.id, existing.projectId, true);
    this.specifications.delete(specId);
  }

  async listDocuments(userId: string, projectId: string) {
    const project = this.assertAccess(userId, projectId, false);
    const docs = Array.from(this.documents.values())
      .filter((d) => d.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const activeBaseline =
      Array.from(this.scopeBaselines.values()).find(
        (b) => b.projectId === projectId && b.status === 'approved',
      ) ?? null;
    const multi = analyzeMultipleDocuments({
      documents: docs,
      projectType: project.projectType,
      activeBaseline,
    });
    return {
      documents: docs,
      crossDocumentFindings: multi.findings,
      totalContradictions: multi.totalContradictions,
    };
  }

  async uploadDocument(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      documentId?: string;
      fileName: string;
      mimeType?: string;
      bytes: Uint8Array;
      ocrProvider?: PdfOcrProvider | null;
      ocrDpi?: number;
      ocrTimeoutMs?: number;
      ocrMaxPages?: number;
    },
  ): Promise<ProjectDocument> {
    const project = this.assertAccess(user.id, projectId, true);
    const parsed = await parseUploadedDocument({
      fileName: input.fileName,
      mimeType: input.mimeType,
      bytes: input.bytes,
      ocrProvider: input.ocrProvider,
      ocrDpi: input.ocrDpi,
      ocrTimeoutMs: input.ocrTimeoutMs,
      ocrMaxPages: input.ocrMaxPages,
    });
    const rawAnalysis = analyzeRequest(parsed.extractedText, project.projectType);
    const analyzed = applyOcrConfidenceSafeguards(
      rawAnalysis,
      parsed.segments,
      parsed.extractionMetadata,
    );
    const now = new Date().toISOString();

    const existing = input.documentId ? this.documents.get(input.documentId) : undefined;
    if (existing) {
      if (existing.projectId !== projectId) {
        throw new StoreError('FORBIDDEN', 'Document does not belong to this project.', 403);
      }
      const nextVersion = existing.currentVersion + 1;
      const versionSnap: DocumentVersionSnapshot = {
        versionNumber: nextVersion,
        fileName: parsed.sanitizedFileName,
        fileHash: parsed.fileHash,
        extractedText: parsed.extractedText,
        segments: parsed.segments,
        pageCount: parsed.pageCount,
        headingCount: parsed.headingCount,
        emailMeta: parsed.emailMeta,
        extractionMetadata: parsed.extractionMetadata,
        uploadedBy: user.displayName,
        uploadedAt: now,
      };
      const updated: ProjectDocument = {
        ...existing,
        fileName: input.fileName,
        sanitizedFileName: parsed.sanitizedFileName,
        format: parsed.format,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.sizeBytes,
        currentVersion: nextVersion,
        versions: [...existing.versions, versionSnap],
        analysisSummary: analyzed,
        requirementIds: analyzed.requirements.map((r) => r.id),
        contradictionsCount: analyzed.conflicts?.length ?? 0,
        updatedAt: now,
      };
      this.documents.set(updated.id, updated);
      this.appendActivity(projectId, user.displayName, 'document_uploaded', {
        actorId: user.id,
        entityId: updated.id,
        metadata: { version: nextVersion, format: updated.format },
      });
      this.addNotification(
        user.id,
        projectId,
        'document_analysis',
        `Analyzed ${updated.sanitizedFileName} (v${nextVersion})`,
        `Extracted ${analyzed.requirements.length} requirement(s) and ${analyzed.conflicts?.length ?? 0} conflict(s).`,
        `doc-${updated.id}-v${nextVersion}`,
      );
      return updated;
    }

    const id = `doc-${randomUUID()}`;
    const doc: ProjectDocument = {
      id,
      projectId,
      storageMode: 'persistent',
      fileName: input.fileName,
      sanitizedFileName: parsed.sanitizedFileName,
      format: parsed.format,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.sizeBytes,
      currentVersion: 1,
      versions: [
        {
          versionNumber: 1,
          fileName: parsed.sanitizedFileName,
          fileHash: parsed.fileHash,
          extractedText: parsed.extractedText,
          segments: parsed.segments,
          pageCount: parsed.pageCount,
          headingCount: parsed.headingCount,
          emailMeta: parsed.emailMeta,
          extractionMetadata: parsed.extractionMetadata,
          uploadedBy: user.displayName,
          uploadedAt: now,
        },
      ],
      analysisSummary: analyzed,
      requirementIds: analyzed.requirements.map((r) => r.id),
      contradictionsCount: analyzed.conflicts?.length ?? 0,
      signedAccessNote: 'Private access via server-authenticated project membership only',
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };
    this.documents.set(id, doc);
    this.appendActivity(projectId, user.displayName, 'document_uploaded', {
      actorId: user.id,
      entityId: doc.id,
      metadata: { version: 1, format: doc.format },
    });
    this.addNotification(
      user.id,
      projectId,
      'document_analysis',
      `Ingested ${doc.sanitizedFileName}`,
      `Parsed ${doc.format.toUpperCase()} document with ${analyzed.requirements.length} finding(s).`,
      `doc-${doc.id}-v1`,
    );
    return doc;
  }

  async deleteDocument(user: AuthenticatedUser, documentId: string): Promise<void> {
    const existing = this.documents.get(documentId);
    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Document not found.', 404);
    }
    this.assertAccess(user.id, existing.projectId, true);
    this.documents.delete(documentId);
    this.appendActivity(existing.projectId, user.displayName, 'document_deleted', {
      actorId: user.id,
      entityId: documentId,
    });
  }

  async listIntegrations(userId: string, projectId: string) {
    this.assertAccess(userId, projectId, false);
    const connections = Array.from(this.integrations.values()).filter(
      (c) => c.projectId === projectId,
    );
    const issueLinks = Array.from(this.issueLinks.values()).filter(
      (l) => l.projectId === projectId,
    );
    return { connections, issueLinks };
  }

  async connectIntegration(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      provider: IntegrationProvider;
      accountIdentity: string;
      externalResourceId: string;
      externalResourceLabel?: string;
      permissionScope?: string[];
      secretToken: string;
      notificationPrefs?: SlackNotificationPrefs;
    },
  ): Promise<IntegrationConnection> {
    this.assertAccess(user.id, projectId, true);
    const now = new Date().toISOString();
    const existing = Array.from(this.integrations.values()).find(
      (c) => c.projectId === projectId && c.provider === input.provider,
    );
    const id = existing?.id ?? `int-${randomUUID()}`;
    const conn: IntegrationConnection = {
      id,
      projectId,
      provider: input.provider,
      status: 'connected',
      accountIdentity: input.accountIdentity.trim(),
      permissionScope: input.permissionScope ?? ['issues:write', 'issues:read'],
      externalResourceId: input.externalResourceId.trim(),
      externalResourceLabel: input.externalResourceLabel?.trim(),
      syncStatus: 'idle',
      notificationPrefs: input.notificationPrefs,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.integrations.set(id, conn);
    this.integrationSecrets.set(id, encryptIntegrationSecret(input.secretToken.trim()));
    this.appendActivity(projectId, user.displayName, 'integration_connected', {
      actorId: user.id,
      entityId: id,
      metadata: { provider: input.provider, resource: conn.externalResourceId },
    });
    return conn;
  }

  async revokeIntegration(
    user: AuthenticatedUser,
    integrationId: string,
  ): Promise<IntegrationConnection> {
    const conn = this.integrations.get(integrationId);
    if (!conn) {
      throw new StoreError('NOT_FOUND', 'Integration connection not found.', 404);
    }
    this.assertAccess(user.id, conn.projectId, true);
    const updated: IntegrationConnection = {
      ...conn,
      status: 'disconnected',
      syncStatus: 'idle',
      updatedAt: new Date().toISOString(),
    };
    this.integrations.set(integrationId, updated);
    this.integrationSecrets.delete(integrationId);
    this.appendActivity(conn.projectId, user.displayName, 'integration_revoked', {
      actorId: user.id,
      entityId: integrationId,
      metadata: { provider: conn.provider },
    });
    return updated;
  }

  async pushStoriesToIntegration(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      integrationId: string;
      specId: string;
      storyIds: string[];
      confirmedPush: boolean;
      fetchImpl?: typeof fetch;
    },
  ): Promise<{ createdLinks: ExternalIssueLink[]; skippedDuplicates: string[] }> {
    this.assertAccess(user.id, projectId, true);
    if (!input.confirmedPush) {
      throw new StoreError(
        'BAD_REQUEST',
        'Explicit confirmation is required before creating issues in external trackers.',
        400,
      );
    }

    const conn = this.integrations.get(input.integrationId);
    if (!conn || conn.projectId !== projectId || conn.status !== 'connected') {
      throw new StoreError('BAD_REQUEST', 'Active integration connection required.', 400);
    }
    if (conn.provider === 'slack') {
      throw new StoreError(
        'BAD_REQUEST',
        'Slack is a notification provider, not an issue tracker.',
        400,
      );
    }
    const spec = this.specifications.get(input.specId);
    if (!spec || spec.projectId !== projectId) {
      throw new StoreError('NOT_FOUND', 'Specification not found.', 404);
    }

    const ciphertext = this.integrationSecrets.get(conn.id);
    if (!ciphertext) {
      throw new StoreError('CONFLICT', 'Integration credentials missing or revoked.', 409);
    }
    const secretToken = decryptIntegrationSecret(ciphertext);

    const createdLinks: ExternalIssueLink[] = [];
    const skippedDuplicates: string[] = [];

    for (const storyId of input.storyIds) {
      const story = spec.userStories.find((s) => s.storyId === storyId || s.id === storyId);
      if (!story) continue;
      if (story.approvalStatus !== 'Approved') {
        throw new StoreError(
          'CONFLICT',
          `Story ${story.storyId} is not Approved; unapproved requirements cannot be pushed automatically.`,
          409,
        );
      }

      const duplicate = Array.from(this.issueLinks.values()).find(
        (l) => l.integrationId === conn.id && l.sourceStoryId === story.storyId,
      );
      if (duplicate) {
        skippedDuplicates.push(story.storyId);
        continue;
      }

      try {
        const created = await createExternalIssueForStory({
          provider: conn.provider,
          connection: conn,
          secretToken,
          story,
          fetchImpl: input.fetchImpl,
        });
        const link: ExternalIssueLink = {
          id: `link-${randomUUID()}`,
          projectId,
          integrationId: conn.id,
          provider: conn.provider,
          sourceStoryId: story.storyId,
          requirementIds: story.sourceRequirementIds,
          externalIssueKey: created.externalIssueKey,
          externalIssueUrl: created.externalIssueUrl,
          title: created.title,
          status: created.status,
          priority: story.priority,
          syncedAt: new Date().toISOString(),
        };
        this.issueLinks.set(link.id, link);
        createdLinks.push(link);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'External issue creation failed.';
        this.integrations.set(conn.id, {
          ...conn,
          status: 'error',
          syncStatus: 'error',
          errorMessage: msg,
          updatedAt: new Date().toISOString(),
        });
        this.addNotification(
          user.id,
          projectId,
          'integration_failure',
          `${conn.provider.toUpperCase()} sync failed`,
          msg,
          `int-fail-${conn.id}-${Date.now()}`,
        );
        throw err;
      }
    }

    const now = new Date().toISOString();
    this.integrations.set(conn.id, {
      ...conn,
      syncStatus: 'synced',
      lastSyncAt: now,
      errorMessage: undefined,
      updatedAt: now,
    });
    this.appendActivity(projectId, user.displayName, 'integration_synced', {
      actorId: user.id,
      entityId: conn.id,
      metadata: { provider: conn.provider, created: createdLinks.length },
    });
    if (createdLinks.length > 0) {
      this.addNotification(
        user.id,
        projectId,
        'integration_sync',
        `Pushed ${createdLinks.length} issue(s) to ${conn.provider.toUpperCase()}`,
        `Linked external keys: ${createdLinks.map((l) => l.externalIssueKey).join(', ')}`,
        `int-sync-${conn.id}-${createdLinks.map((l) => l.externalIssueKey).join(',')}`,
      );
    }

    return { createdLinks, skippedDuplicates };
  }

  async syncIntegrationStatuses(
    user: AuthenticatedUser,
    integrationId: string,
  ): Promise<{ connection: IntegrationConnection; issueLinks: ExternalIssueLink[] }> {
    const conn = this.integrations.get(integrationId);
    if (!conn) {
      throw new StoreError('NOT_FOUND', 'Integration connection not found.', 404);
    }
    this.assertAccess(user.id, conn.projectId, true);
    const now = new Date().toISOString();
    const updated: IntegrationConnection = {
      ...conn,
      syncStatus: 'synced',
      lastSyncAt: now,
      errorMessage: undefined,
      updatedAt: now,
    };
    this.integrations.set(integrationId, updated);
    const links = Array.from(this.issueLinks.values()).filter((l) => l.integrationId === conn.id);
    return { connection: updated, issueLinks: links };
  }

  async sendSlackUpdate(
    user: AuthenticatedUser,
    projectId: string,
    input: { eventTitle: string; summaryText: string; fetchImpl?: typeof fetch },
  ): Promise<void> {
    const project = this.assertAccess(user.id, projectId, true);
    const slackConn = Array.from(this.integrations.values()).find(
      (c) => c.projectId === projectId && c.provider === 'slack' && c.status === 'connected',
    );
    if (!slackConn) {
      throw new StoreError('BAD_REQUEST', 'No connected Slack integration for this project.', 400);
    }
    const ciphertext = this.integrationSecrets.get(slackConn.id);
    if (!ciphertext) {
      throw new StoreError('CONFLICT', 'Slack credentials missing or revoked.', 409);
    }
    const secret = decryptIntegrationSecret(ciphertext);
    await sendSlackSummaryNotification({
      webhookUrlOrToken: secret,
      channelId: slackConn.externalResourceId,
      projectName: project.name,
      eventTitle: input.eventTitle,
      summaryText: input.summaryText,
      fetchImpl: input.fetchImpl,
    });
    const now = new Date().toISOString();
    this.integrations.set(slackConn.id, {
      ...slackConn,
      syncStatus: 'synced',
      lastSyncAt: now,
      updatedAt: now,
    });
  }

  async listNotifications(userId: string): Promise<WorkspaceNotification[]> {
    return Array.from(this.notifications.values())
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50)
      .map((n) => {
        const { userId: _uid, ...rest } = n;
        void _uid;
        return rest;
      });
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    const notif = this.notifications.get(notificationId);
    if (!notif || notif.userId !== userId) {
      throw new StoreError('NOT_FOUND', 'Notification not found.', 404);
    }
    this.notifications.set(notificationId, { ...notif, read: true });
  }

  async globalSearch(userId: string, query: string): Promise<GlobalSearchResult[]> {
    const accessibleProjects = await this.listProjects(userId);
    const specsByProject = new Map<string, SpecificationDocument[]>();
    const docsByProject = new Map<string, ProjectDocument[]>();
    const reqsByProject = new Map<
      string,
      Array<{ id: string; label: string; sourceQuote: string | null }>
    >();
    const proposalsByProject = new Map<
      string,
      Array<{ id: string; explanation: string; evidenceQuote: string | null }>
    >();

    for (const p of accessibleProjects) {
      specsByProject.set(
        p.id,
        Array.from(this.specifications.values()).filter((s) => s.projectId === p.id),
      );
      docsByProject.set(
        p.id,
        Array.from(this.documents.values()).filter((d) => d.projectId === p.id),
      );
      const latestAna = Array.from(this.analyses.values())
        .filter((a) => a.projectId === p.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      reqsByProject.set(
        p.id,
        (latestAna?.result.requirements ?? []).map((r) => ({
          id: r.id,
          label: r.label,
          sourceQuote: r.sourceQuote,
        })),
      );
      proposalsByProject.set(
        p.id,
        Array.from(this.scopeProposals.values())
          .filter((sp) => sp.projectId === p.id)
          .map((sp) => ({
            id: sp.id,
            explanation: sp.explanation,
            evidenceQuote: sp.evidenceQuote,
          })),
      );
    }

    return executePermissionScopedSearch({
      query,
      projects: accessibleProjects,
      specsByProject,
      docsByProject,
      reqsByProject,
      proposalsByProject,
    });
  }
}

/**
 * Production PostgreSQL store backed by Supabase tables (0001_p1_core_schema.sql + RLS).
 * Enforces explicit application-level ownership checks in addition to DB constraints.
 */
export class SupabaseWorkspaceStore implements WorkspaceStore {
  constructor(private readonly db: SupabaseClient) {}

  private async appendActivity(
    projectId: string,
    actor: string,
    eventType: ActivityEventType,
    options: {
      actorId?: string;
      entityId?: string;
      metadata?: Record<string, string | number | boolean>;
    } = {},
  ): Promise<void> {
    await this.db.from('activity_events').insert({
      project_id: projectId,
      actor,
      actor_id: options.actorId ?? null,
      event_type: eventType,
      entity_id: options.entityId ?? null,
      metadata: options.metadata ?? {},
    });
  }

  private mapProject(row: Record<string, unknown>): Project {
    return {
      id: String(row.id),
      ownerId: String(row.owner_id),
      name: String(row.name),
      description: String(row.description ?? ''),
      projectType: row.project_type as ProjectType,
      clientName:
        typeof row.client_name === 'string' && row.client_name ? row.client_name : undefined,
      status: row.status as ProjectStatus,
      ...(row.is_demo === true ? { isDemo: true } : {}),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapAnalysis(row: Record<string, unknown>): SavedAnalysis {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      createdBy: String(row.created_by),
      title: String(row.title),
      originalText: String(row.original_text),
      projectType: row.project_type as ProjectType,
      mode: row.mode as SavedAnalysis['mode'],
      reviewLevel: row.review_level as SavedAnalysis['reviewLevel'],
      result: row.result_payload as AnalysisResult,
      editableBrief: row.editable_brief as ProjectBrief,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapVersion(row: Record<string, unknown>): BriefVersion {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      analysisId: typeof row.analysis_id === 'string' ? row.analysis_id : undefined,
      parentVersionId:
        typeof row.parent_version_id === 'string' ? row.parent_version_id : undefined,
      versionNumber: Number(row.version_number),
      authorId: String(row.author_id),
      authorName: String(row.author_name),
      description: String(row.description),
      changeSummary: String(row.change_summary ?? ''),
      approvalStatus: row.approval_status as BriefVersionStatus,
      briefSnapshot: row.brief_snapshot as ProjectBrief,
      requirementSnapshot: (row.requirement_snapshot as Requirement[]) ?? [],
      missingSnapshot: (row.missing_snapshot as MissingDecision[]) ?? [],
      conflictSnapshot: (row.conflict_snapshot as ContradictionFinding[]) ?? [],
      createdAt: String(row.created_at),
    };
  }

  private mapShareLink(row: Record<string, unknown>): ShareLink {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      analysisId: typeof row.analysis_id === 'string' ? row.analysis_id : undefined,
      createdBy: String(row.created_by),
      label: String(row.label),
      tokenHash: String(row.token_hash),
      permissions: row.permissions as SharePermissions,
      expiresAt: String(row.expires_at),
      revokedAt: typeof row.revoked_at === 'string' ? row.revoked_at : undefined,
      lastAccessedAt: typeof row.last_accessed_at === 'string' ? row.last_accessed_at : undefined,
      createdAt: String(row.created_at),
    };
  }

  private mapSubmission(row: Record<string, unknown>): ClientSubmission {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      analysisId: typeof row.analysis_id === 'string' ? row.analysis_id : undefined,
      shareLinkId: typeof row.share_link_id === 'string' ? row.share_link_id : undefined,
      responderName: String(row.responder_name),
      answers: (row.answers as ClientSubmission['answers']) ?? [],
      additionalNotes: String(row.additional_notes ?? ''),
      requirementDecisions:
        (row.requirement_decisions as ClientSubmission['requirementDecisions']) ?? [],
      proposals: (row.proposals as ClientSubmission['proposals']) ?? [],
      status: row.status as ClientSubmissionStatus,
      createdAt: String(row.created_at),
      reviewedAt: typeof row.reviewed_at === 'string' ? row.reviewed_at : undefined,
    };
  }

  private async assertAccess(
    userId: string,
    projectId: string,
    requireWrite = false,
  ): Promise<Project> {
    const { data: projRow } = await this.db
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .maybeSingle();

    if (!projRow) {
      throw new StoreError('NOT_FOUND', 'Project not found.', 404);
    }

    const project = this.mapProject(projRow as Record<string, unknown>);
    const callerIsDemo = DEMO_PERSONA_CATALOG.some((item) => item.demoUserId === userId);
    if (Boolean(project.isDemo) !== callerIsDemo) {
      throw new StoreError(
        'FORBIDDEN',
        'Demo and production workspaces are strictly isolated.',
        403,
      );
    }
    if (project.ownerId === userId) {
      return project;
    }

    const { data: member } = await this.db
      .from('project_members')
      .select('role')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .maybeSingle();

    if (!member) {
      throw new StoreError('FORBIDDEN', 'You do not have permission to access this project.', 403);
    }
    if (requireWrite && member.role === 'viewer') {
      throw new StoreError('FORBIDDEN', 'Viewers cannot modify this project.', 403);
    }
    return project;
  }

  async getOrCreateProfile(user: AuthenticatedUser): Promise<UserProfile> {
    const { data: existing } = await this.db
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (existing) {
      return {
        id: String(existing.id),
        email: String(existing.email),
        displayName: String(existing.display_name ?? user.displayName),
        avatarUrl:
          typeof existing.avatar_url === 'string' && existing.avatar_url
            ? existing.avatar_url
            : undefined,
        createdAt: String(existing.created_at),
        updatedAt: String(existing.updated_at),
      };
    }

    const { data: created, error } = await this.db
      .from('profiles')
      .insert({
        id: user.id,
        email: user.email,
        display_name: user.displayName,
        avatar_url: user.avatarUrl ?? null,
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new Error(error?.message ?? 'Failed to initialize user profile.');
    }

    return {
      id: String(created.id),
      email: String(created.email),
      displayName: String(created.display_name ?? user.displayName),
      avatarUrl:
        typeof created.avatar_url === 'string' && created.avatar_url
          ? created.avatar_url
          : undefined,
      createdAt: String(created.created_at),
      updatedAt: String(created.updated_at),
    };
  }

  async updateProfile(
    userId: string,
    patch: { displayName?: string; avatarUrl?: string | null },
  ): Promise<UserProfile> {
    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.displayName !== undefined) updatePayload.display_name = patch.displayName;
    if (patch.avatarUrl !== undefined) updatePayload.avatar_url = patch.avatarUrl;

    const { data, error } = await this.db
      .from('profiles')
      .update(updatePayload)
      .eq('id', userId)
      .select('*')
      .single();

    if (error || !data) {
      throw new StoreError('NOT_FOUND', 'Profile not found.', 404);
    }

    return {
      id: String(data.id),
      email: String(data.email),
      displayName: String(data.display_name ?? ''),
      avatarUrl:
        typeof data.avatar_url === 'string' && data.avatar_url ? data.avatar_url : undefined,
      createdAt: String(data.created_at),
      updatedAt: String(data.updated_at),
    };
  }

  async deleteAccount(userId: string): Promise<void> {
    await this.db.from('projects').delete().eq('owner_id', userId);
    await this.db.from('profiles').delete().eq('id', userId);
    await this.db.auth.admin.deleteUser(userId);
  }

  async listProjects(
    userId: string,
    filters: {
      status?: ProjectStatus | 'recent';
      search?: string;
      sort?: 'updated' | 'created' | 'name';
    } = {},
  ): Promise<Project[]> {
    const { data: memberRows } = await this.db
      .from('project_members')
      .select('project_id')
      .eq('user_id', userId);

    const memberIds = (memberRows ?? []).map((r) => String(r.project_id));
    let query = this.db.from('projects').select('*');
    if (memberIds.length > 0) {
      query = query.or(`owner_id.eq.${userId},id.in.(${memberIds.join(',')})`);
    } else {
      query = query.eq('owner_id', userId);
    }

    if (filters.status && filters.status !== 'recent') {
      query = query.eq('status', filters.status);
    }

    const { data } = await query;
    const callerIsDemo = DEMO_PERSONA_CATALOG.some((item) => item.demoUserId === userId);
    let projects = (data ?? [])
      .map((row) => this.mapProject(row as Record<string, unknown>))
      .filter((p) => Boolean(p.isDemo) === callerIsDemo);

    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      projects = projects.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.clientName ?? '').toLowerCase().includes(q),
      );
    }

    const sortBy = filters.sort ?? 'updated';
    projects.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'created') return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    return filters.status === 'recent' ? projects.slice(0, 6) : projects;
  }

  async getProjectWorkspace(userId: string, projectId: string): Promise<ProjectWorkspaceDetail> {
    const project = await this.assertAccess(userId, projectId, false);
    const [analysesRes, versions, shareLinks, submissionsRes, activityEvents] = await Promise.all([
      this.db
        .from('analyses')
        .select('*')
        .eq('project_id', projectId)
        .order('updated_at', { ascending: false }),
      this.listVersions(userId, projectId),
      this.listShareLinks(userId, projectId),
      this.db
        .from('client_responses')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false }),
      this.listActivity(userId, projectId),
    ]);

    return {
      project,
      analyses: (analysesRes.data ?? []).map((r) => this.mapAnalysis(r as Record<string, unknown>)),
      versions,
      shareLinks,
      submissions: (submissionsRes.data ?? []).map((r) =>
        this.mapSubmission(r as Record<string, unknown>),
      ),
      activityEvents,
    };
  }

  async createProject(
    user: AuthenticatedUser,
    input: {
      name: string;
      description: string;
      projectType: ProjectType;
      clientName?: string;
      status: ProjectStatus;
    },
  ): Promise<Project> {
    await this.getOrCreateProfile(user);
    const { data, error } = await this.db
      .from('projects')
      .insert({
        owner_id: user.id,
        name: input.name,
        description: input.description,
        project_type: input.projectType,
        client_name: input.clientName ?? null,
        status: input.status,
        is_demo: Boolean(user.isDemo),
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to create project.');
    }

    const project = this.mapProject(data as Record<string, unknown>);
    await this.appendActivity(project.id, user.displayName, 'project_created', {
      actorId: user.id,
      entityId: project.id,
      metadata: { projectType: project.projectType, status: project.status },
    });
    return project;
  }

  async updateProject(
    user: AuthenticatedUser,
    projectId: string,
    patch: {
      name?: string;
      description?: string;
      projectType?: ProjectType;
      clientName?: string | null;
      status?: ProjectStatus;
    },
  ): Promise<Project> {
    await this.assertAccess(user.id, projectId, true);
    const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) updateFields.name = patch.name;
    if (patch.description !== undefined) updateFields.description = patch.description;
    if (patch.projectType !== undefined) updateFields.project_type = patch.projectType;
    if (patch.clientName !== undefined) updateFields.client_name = patch.clientName;
    if (patch.status !== undefined) updateFields.status = patch.status;

    const { data, error } = await this.db
      .from('projects')
      .update(updateFields)
      .eq('id', projectId)
      .select('*')
      .single();

    if (error || !data) {
      throw new StoreError('NOT_FOUND', 'Project not found.', 404);
    }
    const updated = this.mapProject(data as Record<string, unknown>);
    await this.appendActivity(
      projectId,
      user.displayName,
      patch.status === 'archived' ? 'project_archived' : 'project_updated',
      { actorId: user.id, entityId: projectId, metadata: { status: updated.status } },
    );
    return updated;
  }

  async duplicateProject(user: AuthenticatedUser, projectId: string): Promise<Project> {
    const source = await this.assertAccess(user.id, projectId, false);
    const cloned = await this.createProject(user, {
      name: `${source.name} (Copy)`,
      description: source.description,
      projectType: source.projectType,
      clientName: source.clientName,
      status: 'draft',
    });

    const { data: sourceAnalyses } = await this.db
      .from('analyses')
      .select('*')
      .eq('project_id', projectId);

    for (const row of sourceAnalyses ?? []) {
      const mapped = this.mapAnalysis(row as Record<string, unknown>);
      await this.saveAnalysis(user, cloned.id, {
        title: `${mapped.title} (Copy)`,
        result: mapped.result,
        editableBrief: mapped.editableBrief,
      });
    }

    await this.appendActivity(cloned.id, user.displayName, 'project_duplicated', {
      actorId: user.id,
      entityId: cloned.id,
      metadata: { sourceProjectId: projectId },
    });
    return cloned;
  }

  async deleteProject(user: AuthenticatedUser, projectId: string): Promise<void> {
    const existing = await this.assertAccess(user.id, projectId, true);
    if (existing.ownerId !== user.id) {
      throw new StoreError('FORBIDDEN', 'Only the project owner can delete a project.', 403);
    }
    await this.db.from('projects').delete().eq('id', projectId);
  }

  async saveAnalysis(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      title: string;
      result: AnalysisResult;
      editableBrief?: ProjectBrief;
    },
  ): Promise<SavedAnalysis> {
    await this.assertAccess(user.id, projectId, true);
    const now = new Date().toISOString();
    const { data, error } = await this.db
      .from('analyses')
      .insert({
        project_id: projectId,
        created_by: user.id,
        title: input.title,
        original_text: input.result.originalText,
        project_type: input.result.projectType,
        mode: input.result.mode,
        review_level: input.result.reviewLevel,
        result_payload: input.result,
        editable_brief: input.editableBrief ?? input.result.brief,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to save analysis.');
    }

    const saved = this.mapAnalysis(data as Record<string, unknown>);

    if (input.result.requirements.length > 0) {
      await this.db.from('requirements').insert(
        input.result.requirements.map((r) => ({
          analysis_id: saved.id,
          project_id: projectId,
          req_id: r.id,
          category: r.category,
          classification: r.classification,
          label: r.label,
          source_quote: r.sourceQuote,
          explanation: r.explanation,
          verification_status: r.verificationStatus,
          origin: r.origin ?? 'Rules',
          approval_status: r.approvalStatus ?? 'Pending',
          priority: r.priority ?? 'medium',
          source_document_id: r.sourceDocumentId ?? 'initial-request',
          source_span: r.sourceSpan ?? null,
          dependencies: r.dependencies ?? [],
          modification_history: r.modificationHistory ?? [],
        })),
      );
    }

    await this.db.from('projects').update({ updated_at: now }).eq('id', projectId);
    await this.appendActivity(projectId, user.displayName, 'analysis_completed', {
      actorId: user.id,
      entityId: saved.id,
      metadata: { requirementCount: saved.result.requirements.length },
    });
    return saved;
  }

  async getAnalysis(userId: string, analysisId: string): Promise<SavedAnalysis> {
    const { data } = await this.db.from('analyses').select('*').eq('id', analysisId).maybeSingle();

    if (!data) {
      throw new StoreError('NOT_FOUND', 'Analysis not found.', 404);
    }
    const analysis = this.mapAnalysis(data as Record<string, unknown>);
    await this.assertAccess(userId, analysis.projectId, false);
    return analysis;
  }

  async updateAnalysis(
    user: AuthenticatedUser,
    analysisId: string,
    patch: {
      title?: string;
      editableBrief?: ProjectBrief;
      result?: AnalysisResult;
      activityType?: ActivityEventType;
      entityId?: string;
    },
  ): Promise<SavedAnalysis> {
    const existing = await this.getAnalysis(user.id, analysisId);
    await this.assertAccess(user.id, existing.projectId, true);
    const now = new Date().toISOString();

    const nextResult = patch.result
      ? { ...patch.result, originalText: existing.originalText }
      : existing.result;

    const { data, error } = await this.db
      .from('analyses')
      .update({
        title: patch.title ?? existing.title,
        editable_brief: patch.editableBrief ?? existing.editableBrief,
        result_payload: nextResult,
        updated_at: now,
      })
      .eq('id', analysisId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to update analysis.');
    }
    await this.db.from('projects').update({ updated_at: now }).eq('id', existing.projectId);

    if (patch.activityType) {
      await this.appendActivity(existing.projectId, user.displayName, patch.activityType, {
        actorId: user.id,
        entityId: patch.entityId ?? analysisId,
      });
    }
    return this.mapAnalysis(data as Record<string, unknown>);
  }

  async duplicateAnalysis(user: AuthenticatedUser, analysisId: string): Promise<SavedAnalysis> {
    const existing = await this.getAnalysis(user.id, analysisId);
    return this.saveAnalysis(user, existing.projectId, {
      title: `${existing.title} (Copy)`,
      result: existing.result,
      editableBrief: existing.editableBrief,
    });
  }

  async deleteAnalysis(user: AuthenticatedUser, analysisId: string): Promise<void> {
    const existing = await this.getAnalysis(user.id, analysisId);
    await this.assertAccess(user.id, existing.projectId, true);
    await this.db.from('analyses').delete().eq('id', analysisId);
    await this.appendActivity(existing.projectId, user.displayName, 'analysis_deleted', {
      actorId: user.id,
      entityId: analysisId,
    });
  }

  async listVersions(userId: string, projectId: string): Promise<BriefVersion[]> {
    await this.assertAccess(userId, projectId, false);
    const { data } = await this.db
      .from('brief_versions')
      .select('*')
      .eq('project_id', projectId)
      .order('version_number', { ascending: false });

    return (data ?? []).map((row) => this.mapVersion(row as Record<string, unknown>));
  }

  async createVersion(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      analysisId?: string;
      parentVersionId?: string;
      description: string;
      approvalStatus?: BriefVersionStatus;
      briefSnapshot: ProjectBrief;
      requirementSnapshot: Requirement[];
      missingSnapshot: MissingDecision[];
      conflictSnapshot: ContradictionFinding[];
    },
  ): Promise<BriefVersion> {
    await this.assertAccess(user.id, projectId, true);
    const existingVersions = await this.listVersions(user.id, projectId);
    const nextNumber =
      existingVersions.length > 0
        ? Math.max(...existingVersions.map((v) => v.versionNumber)) + 1
        : 1;
    const baseline =
      (input.parentVersionId
        ? existingVersions.find((v) => v.id === input.parentVersionId)
        : existingVersions[0]) ?? null;

    let changeSummary = 'Initial version snapshot';
    if (baseline) {
      const diff = compareBriefVersions(baseline, {
        ...baseline,
        versionNumber: nextNumber,
        briefSnapshot: input.briefSnapshot,
        requirementSnapshot: input.requirementSnapshot,
        missingSnapshot: input.missingSnapshot,
        conflictSnapshot: input.conflictSnapshot,
      });
      changeSummary = formatDiffSummary(diff);
    }

    const { data, error } = await this.db
      .from('brief_versions')
      .insert({
        project_id: projectId,
        analysis_id: input.analysisId ?? null,
        parent_version_id: input.parentVersionId ?? baseline?.id ?? null,
        version_number: nextNumber,
        author_id: user.id,
        author_name: user.displayName,
        description: input.description,
        change_summary: changeSummary,
        approval_status: input.approvalStatus ?? 'draft',
        brief_snapshot: input.briefSnapshot,
        requirement_snapshot: input.requirementSnapshot,
        missing_snapshot: input.missingSnapshot,
        conflict_snapshot: input.conflictSnapshot,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to save immutable brief version.');
    }

    const version = this.mapVersion(data as Record<string, unknown>);
    await this.db
      .from('projects')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', projectId);
    await this.appendActivity(projectId, user.displayName, 'brief_version_created', {
      actorId: user.id,
      entityId: version.id,
      metadata: { versionNumber: nextNumber, approvalStatus: version.approvalStatus },
    });
    return version;
  }

  async listShareLinks(userId: string, projectId: string): Promise<ShareLink[]> {
    await this.assertAccess(userId, projectId, false);
    const { data } = await this.db
      .from('share_links')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    return (data ?? []).map((row) => this.mapShareLink(row as Record<string, unknown>));
  }

  async createShareLink(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      analysisId?: string;
      label: string;
      expiresInDays: number;
      permissions: SharePermissions;
    },
  ): Promise<{ link: ShareLink; rawToken: string }> {
    await this.assertAccess(user.id, projectId, true);
    const rawToken = generateShareToken();
    const tokenHash = hashShareToken(rawToken);
    const expiresAt = new Date(
      Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { data, error } = await this.db
      .from('share_links')
      .insert({
        project_id: projectId,
        analysis_id: input.analysisId ?? null,
        created_by: user.id,
        label: input.label,
        token_hash: tokenHash,
        permissions: input.permissions,
        expires_at: expiresAt,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to create share link.');
    }
    const link = this.mapShareLink(data as Record<string, unknown>);
    await this.appendActivity(projectId, user.displayName, 'share_link_generated', {
      actorId: user.id,
      entityId: link.id,
      metadata: {
        answerQuestions: input.permissions.answerQuestions,
        approveRequirements: input.permissions.approveRequirements,
      },
    });
    return { link, rawToken };
  }

  async revokeShareLink(user: AuthenticatedUser, linkId: string): Promise<ShareLink> {
    const { data: existing } = await this.db
      .from('share_links')
      .select('*')
      .eq('id', linkId)
      .maybeSingle();

    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Share link not found.', 404);
    }
    const mapped = this.mapShareLink(existing as Record<string, unknown>);
    await this.assertAccess(user.id, mapped.projectId, true);

    const { data: updated, error } = await this.db
      .from('share_links')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', linkId)
      .select('*')
      .single();

    if (error || !updated) {
      throw new Error(error?.message ?? 'Failed to revoke share link.');
    }
    const revoked = this.mapShareLink(updated as Record<string, unknown>);
    await this.appendActivity(revoked.projectId, user.displayName, 'share_link_revoked', {
      actorId: user.id,
      entityId: revoked.id,
    });
    return revoked;
  }

  private async resolveActiveLink(rawToken: string) {
    const hash = hashShareToken(rawToken);
    const { data: linkRow } = await this.db
      .from('share_links')
      .select('*')
      .eq('token_hash', hash)
      .maybeSingle();

    if (!linkRow) {
      throw new StoreError('NOT_FOUND', 'Share link is invalid or does not exist.', 404);
    }
    const link = this.mapShareLink(linkRow as Record<string, unknown>);
    if (link.revokedAt) {
      throw new StoreError('TOKEN_REVOKED', 'This client share link has been revoked.', 403);
    }
    if (new Date(link.expiresAt).getTime() <= Date.now()) {
      throw new StoreError('TOKEN_EXPIRED', 'This client share link has expired.', 410);
    }

    const { data: projRow } = await this.db
      .from('projects')
      .select('*')
      .eq('id', link.projectId)
      .maybeSingle();
    if (!projRow) {
      throw new StoreError('NOT_FOUND', 'Associated project not found.', 404);
    }

    const project = this.mapProject(projRow as Record<string, unknown>);
    const { data: analysesRows } = await this.db
      .from('analyses')
      .select('*')
      .eq('project_id', project.id)
      .order('updated_at', { ascending: false });
    const analyses = (analysesRows ?? []).map((r) =>
      this.mapAnalysis(r as Record<string, unknown>),
    );
    const analysis =
      (link.analysisId ? analyses.find((a) => a.id === link.analysisId) : analyses[0]) ?? undefined;

    const { data: versionRow } = await this.db
      .from('brief_versions')
      .select('*')
      .eq('project_id', project.id)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    const latestVersion = versionRow
      ? this.mapVersion(versionRow as Record<string, unknown>)
      : undefined;

    return { link, project, analysis, latestVersion };
  }

  async getPortalByToken(rawToken: string): Promise<ClientPortalView> {
    const { link, project, analysis, latestVersion } = await this.resolveActiveLink(rawToken);
    await this.db
      .from('share_links')
      .update({ last_accessed_at: new Date().toISOString() })
      .eq('id', link.id);

    const reqs = latestVersion?.requirementSnapshot ?? analysis?.result.requirements ?? [];
    const missing = latestVersion?.missingSnapshot ?? analysis?.result.missingDecisions ?? [];
    const questions = analysis?.result.questions ?? [];
    const briefSummary =
      latestVersion?.briefSnapshot.summary ??
      analysis?.editableBrief.summary ??
      project.description;

    const { count } = await this.db
      .from('client_responses')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', project.id);

    return {
      projectId: project.id,
      projectName: project.name,
      projectDescription: project.description,
      projectType: project.projectType,
      permissions: link.permissions,
      expiresAt: link.expiresAt,
      briefSummary: briefSummary || 'Scope review in progress.',
      confirmedRequirements: reqs
        .filter(
          (r) =>
            r.classification === 'Confirmed' && r.approvalStatus !== 'Rejected' && r.sourceQuote,
        )
        .map((r) => ({
          id: r.id,
          category: r.category,
          label: r.label,
          sourceQuote: r.sourceQuote!,
          approvalStatus: r.approvalStatus,
        })),
      unresolvedDecisions: missing.map((m) => ({
        id: m.id,
        category: m.category,
        label: m.label,
      })),
      questions: questions.map((q) => ({
        id: q.id,
        question: q.question,
        priority: q.priority,
      })),
      previousSubmissionsCount: count ?? 0,
    };
  }

  async submitPortalResponse(
    rawToken: string,
    input: {
      responderName: string;
      answers: ClientSubmission['answers'];
      additionalNotes: string;
      requirementDecisions: ClientSubmission['requirementDecisions'];
    },
  ): Promise<ClientSubmission> {
    const { link, project, analysis, latestVersion } = await this.resolveActiveLink(rawToken);
    if (
      link.permissions.readOnly &&
      !link.permissions.answerQuestions &&
      !link.permissions.approveRequirements
    ) {
      throw new StoreError('FORBIDDEN', 'This share link is read-only.', 403);
    }

    const sanitizedAnswers = link.permissions.answerQuestions ? input.answers : [];
    const sanitizedNotes = link.permissions.answerQuestions ? input.additionalNotes : '';
    const sanitizedDecisions = link.permissions.approveRequirements
      ? input.requirementDecisions
      : [];

    const existingReqs = latestVersion?.requirementSnapshot ?? analysis?.result.requirements ?? [];
    const existingMissing =
      latestVersion?.missingSnapshot ?? analysis?.result.missingDecisions ?? [];

    const proposals = buildClientSubmissionProposals(
      {
        answers: sanitizedAnswers,
        additionalNotes: sanitizedNotes,
        requirementDecisions: sanitizedDecisions,
      },
      project.projectType,
      existingReqs,
      existingMissing,
    );

    const { data, error } = await this.db
      .from('client_responses')
      .insert({
        project_id: project.id,
        analysis_id: analysis?.id ?? null,
        share_link_id: link.id,
        responder_name: input.responderName,
        answers: sanitizedAnswers,
        additional_notes: sanitizedNotes,
        requirement_decisions: sanitizedDecisions,
        proposals,
        status: 'pending_review',
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to record client submission.');
    }

    const submission = this.mapSubmission(data as Record<string, unknown>);
    await this.appendActivity(project.id, input.responderName, 'client_response_received', {
      entityId: submission.id,
      metadata: { proposalCount: proposals.length },
    });
    return submission;
  }

  async reviewSubmission(
    user: AuthenticatedUser,
    submissionId: string,
    decisions: ReadonlyArray<{
      proposalId: string;
      decision: 'approved' | 'rejected';
      note?: string;
    }>,
    versionDescription?: string,
  ): Promise<{
    submission: ClientSubmission;
    updatedAnalysis?: SavedAnalysis;
    newVersion?: BriefVersion;
  }> {
    const { data: subRow } = await this.db
      .from('client_responses')
      .select('*')
      .eq('id', submissionId)
      .maybeSingle();

    if (!subRow) {
      throw new StoreError('NOT_FOUND', 'Client submission not found.', 404);
    }
    const submission = this.mapSubmission(subRow as Record<string, unknown>);
    await this.assertAccess(user.id, submission.projectId, true);

    let targetAnalysis: SavedAnalysis | undefined;
    if (submission.analysisId) {
      targetAnalysis = await this.getAnalysis(user.id, submission.analysisId);
    }

    const currentReqs = targetAnalysis?.result.requirements ?? [];
    const currentMissing = targetAnalysis?.result.missingDecisions ?? [];

    const applied = applyReviewedSubmissionProposals(
      currentReqs,
      currentMissing,
      submission.proposals,
      decisions,
    );

    const now = new Date().toISOString();
    if (decisions.length > 0) {
      await this.db.from('approval_records').insert(
        decisions.map((d) => ({
          project_id: submission.projectId,
          analysis_id: targetAnalysis?.id ?? null,
          client_response_id: submission.id,
          target_type: 'reply_proposal',
          target_id: d.proposalId,
          decision: d.decision,
          note: d.note ?? null,
          decided_by: user.id,
          decided_at: now,
        })),
      );
    }

    const pendingRemaining = applied.updatedProposals.some((p) => p.reviewStatus === 'pending');
    const nextStatus: ClientSubmissionStatus = pendingRemaining
      ? applied.appliedCount > 0 || applied.rejectedCount > 0
        ? 'partially_reviewed'
        : submission.status
      : 'completed';

    const { data: updSubRow, error } = await this.db
      .from('client_responses')
      .update({
        proposals: applied.updatedProposals,
        status: nextStatus,
        reviewed_at: now,
      })
      .eq('id', submissionId)
      .select('*')
      .single();

    if (error || !updSubRow) {
      throw new Error(error?.message ?? 'Failed to update client submission review state.');
    }

    let updatedAnalysis: SavedAnalysis | undefined;
    let newVersion: BriefVersion | undefined;
    if (targetAnalysis) {
      const rebuiltBrief = buildBriefFromAnalysis(
        targetAnalysis.projectType,
        applied.requirements,
        applied.missingDecisions,
      );
      updatedAnalysis = await this.updateAnalysis(user, targetAnalysis.id, {
        editableBrief: rebuiltBrief,
        result: {
          ...targetAnalysis.result,
          requirements: applied.requirements,
          missingDecisions: applied.missingDecisions,
          brief: rebuiltBrief,
        },
      });
      if (applied.appliedCount > 0) {
        newVersion = await this.createVersion(user, submission.projectId, {
          analysisId: targetAnalysis.id,
          description:
            versionDescription?.trim() ||
            `Merged ${applied.appliedCount} approved change(s) from ${submission.responderName}`,
          approvalStatus: 'approved',
          briefSnapshot: rebuiltBrief,
          requirementSnapshot: applied.requirements,
          missingSnapshot: applied.missingDecisions,
          conflictSnapshot: targetAnalysis.result.conflicts ?? [],
        });
      }
    }

    await this.appendActivity(submission.projectId, user.displayName, 'client_change_reviewed', {
      actorId: user.id,
      entityId: submission.id,
      metadata: {
        approved: applied.appliedCount,
        rejected: applied.rejectedCount,
      },
    });

    return {
      submission: this.mapSubmission(updSubRow as Record<string, unknown>),
      updatedAnalysis,
      newVersion,
    };
  }

  async listActivity(userId: string, projectId?: string): Promise<ActivityEvent[]> {
    if (projectId) {
      await this.assertAccess(userId, projectId, false);
      const { data } = await this.db
        .from('activity_events')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(50);

      return (data ?? []).map((row) => ({
        id: String(row.id),
        projectId: String(row.project_id),
        actor: String(row.actor),
        actorId: typeof row.actor_id === 'string' ? row.actor_id : undefined,
        eventType: row.event_type as ActivityEventType,
        entityId: typeof row.entity_id === 'string' ? row.entity_id : undefined,
        metadata: (row.metadata as Record<string, string | number | boolean>) ?? {},
        createdAt: String(row.created_at),
      }));
    }

    const projects = await this.listProjects(userId);
    const ids = projects.map((p) => p.id);
    if (ids.length === 0) return [];

    const { data } = await this.db
      .from('activity_events')
      .select('*')
      .in('project_id', ids)
      .order('created_at', { ascending: false })
      .limit(50);

    return (data ?? []).map((row) => ({
      id: String(row.id),
      projectId: String(row.project_id),
      actor: String(row.actor),
      actorId: typeof row.actor_id === 'string' ? row.actor_id : undefined,
      eventType: row.event_type as ActivityEventType,
      entityId: typeof row.entity_id === 'string' ? row.entity_id : undefined,
      metadata: (row.metadata as Record<string, string | number | boolean>) ?? {},
      createdAt: String(row.created_at),
    }));
  }

  async listScopeState(userId: string, projectId: string): Promise<ScopeStateBundle> {
    const project = await this.assertAccess(userId, projectId, false);

    const [baselinesRes, baseReqsRes, proposalsRes, impactsRes, depSnapRes, approvalsRes] =
      await Promise.all([
        this.db
          .from('scope_baselines')
          .select('*')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false }),
        this.db
          .from('scope_baseline_requirements')
          .select('*')
          .eq('project_id', projectId)
          .order('req_id', { ascending: true }),
        this.db
          .from('scope_change_proposals')
          .select('*')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false }),
        this.db.from('scope_change_impacts').select('*').eq('project_id', projectId),
        this.db
          .from('scope_dependency_snapshots')
          .select('*')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false })
          .limit(1),
        this.db
          .from('approval_records')
          .select('*')
          .eq('project_id', projectId)
          .in('target_type', ['scope_baseline', 'scope_proposal'])
          .order('decided_at', { ascending: false }),
      ]);

    const reqRowsByBaseline = new Map<string, Record<string, unknown>[]>();
    for (const r of (baseReqsRes.data ?? []) as Record<string, unknown>[]) {
      const bId = String(r.baseline_id);
      const list = reqRowsByBaseline.get(bId) ?? [];
      list.push(r);
      reqRowsByBaseline.set(bId, list);
    }

    const baselines = ((baselinesRes.data ?? []) as Record<string, unknown>[]).map((row) =>
      mapBaselineRow(row, reqRowsByBaseline.get(String(row.id)) ?? []),
    );

    const impactByProposalId = new Map<string, ScopeChangeImpact>();
    for (const row of (impactsRes.data ?? []) as Record<string, unknown>[]) {
      const mapped = mapImpactRow(row);
      impactByProposalId.set(mapped.proposalId, mapped);
    }

    const proposals = ((proposalsRes.data ?? []) as Record<string, unknown>[]).map((row) =>
      mapProposalRow(row, impactByProposalId.get(String(row.id))),
    );

    const latestSnapRow = (depSnapRes.data ?? [])[0] as Record<string, unknown> | undefined;
    const dependencySnapshot = latestSnapRow ? mapDependencySnapshotRow(latestSnapRow) : null;
    const approvalHistory = ((approvalsRes.data ?? []) as Record<string, unknown>[]).map(
      mapApprovalRecordRow,
    );

    return assembleScopeStateBundle({
      project,
      baselines,
      proposals,
      dependencySnapshot,
      approvalHistory,
    });
  }

  async createScopeBaseline(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      sourceVersionId: string;
      name: string;
      scopeInclusions?: string[];
      scopeExclusions?: string[];
      approveImmediately?: boolean;
      confirmedApproval?: boolean;
    },
  ): Promise<ScopeBaseline> {
    const project = await this.assertAccess(user.id, projectId, true);
    const { data: versionRow } = await this.db
      .from('brief_versions')
      .select('*')
      .eq('id', input.sourceVersionId)
      .eq('project_id', project.id)
      .maybeSingle();

    if (!versionRow) {
      throw new StoreError('NOT_FOUND', 'Source brief version not found for this project.', 404);
    }

    const version = this.mapVersion(versionRow as Record<string, unknown>);
    const draft = buildScopeBaselineDraft({
      id: randomUUID(),
      projectId: project.id,
      sourceVersion: version,
      name: input.name,
      createdBy: user.id,
      createdByName: user.displayName,
      scopeInclusions: input.scopeInclusions,
      scopeExclusions: input.scopeExclusions,
      status: input.approveImmediately ? 'pending_approval' : 'draft',
    });

    const { error: baseErr } = await this.db.from('scope_baselines').insert({
      id: draft.id,
      project_id: draft.projectId,
      source_version_id: draft.sourceVersionId,
      source_version_number: draft.sourceVersionNumber,
      name: draft.name,
      status: draft.status,
      created_by: draft.createdBy,
      created_by_name: draft.createdByName,
      unclear_requirements: draft.unclearRequirements,
      unresolved_decisions: draft.unresolvedDecisions,
      scope_inclusions: draft.scopeInclusions,
      scope_exclusions: draft.scopeExclusions,
      created_at: draft.createdAt,
    });

    if (baseErr) {
      throw new Error(baseErr.message);
    }

    if (draft.approvedRequirements.length > 0) {
      const { error: reqErr } = await this.db.from('scope_baseline_requirements').insert(
        draft.approvedRequirements.map((req) => ({
          baseline_id: draft.id,
          project_id: draft.projectId,
          req_id: req.id,
          priority: req.priority ?? 'medium',
          dependencies: req.dependencies ?? [],
          requirement_snapshot: req,
          created_at: draft.createdAt,
        })),
      );
      if (reqErr) {
        throw new Error(reqErr.message);
      }
    }

    await this.appendActivity(project.id, user.displayName, 'scope_baseline_created', {
      actorId: user.id,
      entityId: draft.id,
      metadata: {
        versionNumber: version.versionNumber,
        approvedCount: draft.approvedRequirements.length,
      },
    });

    if (input.approveImmediately) {
      return this.reviewScopeBaseline(user, draft.id, {
        action: 'approve',
        confirmedApproval: input.confirmedApproval,
      });
    }

    return draft;
  }

  async reviewScopeBaseline(
    user: AuthenticatedUser,
    baselineId: string,
    input: { action: 'approve' | 'reject'; note?: string; confirmedApproval?: boolean },
  ): Promise<ScopeBaseline> {
    const { data: baseRow } = await this.db
      .from('scope_baselines')
      .select('*')
      .eq('id', baselineId)
      .maybeSingle();
    if (!baseRow) {
      throw new StoreError('NOT_FOUND', 'Scope baseline not found.', 404);
    }

    const { data: reqRows } = await this.db
      .from('scope_baseline_requirements')
      .select('*')
      .eq('baseline_id', baselineId);

    const baseline = mapBaselineRow(
      baseRow as Record<string, unknown>,
      (reqRows ?? []) as Record<string, unknown>[],
    );
    await this.assertAccess(user.id, baseline.projectId, true);

    const now = new Date().toISOString();

    if (input.action === 'reject') {
      if (baseline.status === 'approved' || baseline.status === 'superseded') {
        throw new StoreError(
          'CONFLICT',
          `Cannot reject a baseline that is already ${baseline.status}.`,
          409,
        );
      }
      const rejectionReason = input.note?.trim() || 'Rejected by project owner.';
      const { data: updRow, error } = await this.db
        .from('scope_baselines')
        .update({ status: 'rejected', rejection_reason: rejectionReason })
        .eq('id', baselineId)
        .select('*')
        .single();
      if (error || !updRow) {
        throw new Error(error?.message ?? 'Failed to reject baseline.');
      }

      await this.db.from('approval_records').insert({
        project_id: baseline.projectId,
        target_type: 'scope_baseline',
        target_id: baseline.id,
        decision: 'rejected',
        note: rejectionReason,
        decided_by: user.id,
        decided_at: now,
      });
      await this.appendActivity(baseline.projectId, user.displayName, 'scope_baseline_rejected', {
        actorId: user.id,
        entityId: baseline.id,
      });
      return mapBaselineRow(
        updRow as Record<string, unknown>,
        (reqRows ?? []) as Record<string, unknown>[],
      );
    }

    if (!input.confirmedApproval) {
      throw new StoreError(
        'BAD_REQUEST',
        'Explicit confirmation is required before approving a scope baseline.',
        400,
      );
    }

    const { data: verRow } = await this.db
      .from('brief_versions')
      .select('*')
      .eq('id', baseline.sourceVersionId)
      .maybeSingle();
    const sourceVersion = verRow ? this.mapVersion(verRow as Record<string, unknown>) : undefined;
    const check = validateBaselineForApproval(baseline, sourceVersion);
    if (!check.ok) {
      throw new StoreError('CONFLICT', check.reason, 409);
    }

    const { data: approvedRow, error: rpcErr } = await this.db.rpc('approve_scope_baseline_tx', {
      p_baseline_id: baseline.id,
      p_project_id: baseline.projectId,
      p_actor_id: user.id,
    });
    if (rpcErr || !approvedRow) {
      throw new Error(rpcErr?.message ?? 'Failed to approve baseline transactionally.');
    }

    await this.db.from('approval_records').insert({
      project_id: baseline.projectId,
      target_type: 'scope_baseline',
      target_id: baseline.id,
      decision: 'approved',
      note: input.note?.trim() ?? null,
      decided_by: user.id,
      decided_at: now,
    });
    await this.appendActivity(baseline.projectId, user.displayName, 'scope_baseline_approved', {
      actorId: user.id,
      entityId: baseline.id,
      metadata: { sourceVersion: baseline.sourceVersionNumber },
    });

    return mapBaselineRow(
      approvedRow as Record<string, unknown>,
      (reqRows ?? []) as Record<string, unknown>[],
    );
  }

  async analyzeScopeChange(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      baselineId?: string;
      incomingText: string;
      sourceType: ScopeChangeSourceType;
      sourceId?: string;
      sourceLabel?: string;
      aiSemanticHints?: readonly AIScopeSemanticHint[];
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    dependencySnapshot: DependencyImpactSnapshot;
    warnings: string[];
  }> {
    const project = await this.assertAccess(user.id, projectId, true);
    const scopeState = await this.listScopeState(user.id, projectId);
    const targetBaseline = input.baselineId
      ? scopeState.baselines.find((b) => b.id === input.baselineId)
      : scopeState.activeBaseline;

    if (!targetBaseline) {
      throw new StoreError(
        'BAD_REQUEST',
        'An approved scope baseline is required before analyzing incoming scope changes.',
        400,
      );
    }

    const detected = detectScopeChanges({
      projectId: project.id,
      baseline: targetBaseline,
      incomingText: input.incomingText,
      projectType: project.projectType,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      sourceLabel: input.sourceLabel,
      aiSemanticHints: input.aiSemanticHints,
    });

    const normalizedProposals: ScopeChangeProposal[] = detected.proposals.map((p) => {
      const cleanId = p.id.startsWith('prop-') ? p.id.slice(5) : p.id;
      const cleanImpact = p.impact
        ? {
            ...p.impact,
            id: p.impact.id.startsWith('imp-') ? p.impact.id.slice(4) : p.impact.id,
            proposalId: cleanId,
          }
        : undefined;
      return {
        ...p,
        id: cleanId,
        impact: cleanImpact,
      };
    });

    if (normalizedProposals.length > 0) {
      const { error: propErr } = await this.db.from('scope_change_proposals').insert(
        normalizedProposals.map((p) => ({
          id: p.id,
          project_id: p.projectId,
          baseline_id: p.baselineId,
          source_type: p.sourceType,
          source_id: p.sourceId ?? null,
          source_label: p.sourceLabel ?? null,
          classification: p.classification,
          related_requirement_ids: p.relatedRequirementIds,
          original_requirement: p.originalRequirement ?? null,
          proposed_requirement: p.proposedRequirement ?? null,
          evidence_quote: p.evidenceQuote,
          verification_status: p.verificationStatus,
          confidence: p.confidence,
          explanation: p.explanation,
          conflict_finding: p.conflictFinding ?? null,
          review_status: p.reviewStatus,
          created_at: p.createdAt,
        })),
      );
      if (propErr) {
        throw new Error(propErr.message);
      }

      const impacts = normalizedProposals
        .filter((p) => Boolean(p.impact))
        .map((p) => ({
          id: p.impact!.id,
          proposal_id: p.id,
          project_id: p.projectId,
          baseline_id: p.baselineId,
          overall_rating: p.impact!.overallRating,
          dimensions: p.impact!.dimensions,
          affected_requirement_ids: p.impact!.affectedRequirementIds,
          derived_technical_implications: p.impact!.derivedTechnicalImplications,
          suggested_considerations: p.impact!.suggestedConsiderations,
          unresolved_decisions: p.impact!.unresolvedDecisions,
          created_at: p.impact!.createdAt,
        }));
      if (impacts.length > 0) {
        await this.db.from('scope_change_impacts').insert(impacts);
      }
    }

    const existingForBaseline = scopeState.proposals.filter(
      (p) => p.baselineId === targetBaseline.id,
    );
    const rawSnapshot = buildDependencyImpactSnapshot({
      projectId: project.id,
      baseline: targetBaseline,
      proposals: [...normalizedProposals, ...existingForBaseline],
    });
    const dependencySnapshot: DependencyImpactSnapshot = {
      ...rawSnapshot,
      id: rawSnapshot.id.startsWith('dep-') ? rawSnapshot.id.slice(4) : rawSnapshot.id,
    };

    await this.db.from('scope_dependency_snapshots').insert({
      id: dependencySnapshot.id,
      project_id: dependencySnapshot.projectId,
      baseline_id: dependencySnapshot.baselineId ?? null,
      nodes: dependencySnapshot.nodes,
      edges: dependencySnapshot.edges,
      affected_requirement_ids: dependencySnapshot.affectedRequirementIds,
      broken_dependency_ids: dependencySnapshot.brokenDependencyIds,
      unresolved_dependency_ids: dependencySnapshot.unresolvedDependencyIds,
      created_at: dependencySnapshot.createdAt,
    });

    await this.appendActivity(project.id, user.displayName, 'scope_change_analyzed', {
      actorId: user.id,
      entityId: targetBaseline.id,
      metadata: {
        proposals: normalizedProposals.length,
        sourceType: input.sourceType,
      },
    });

    return {
      proposals: normalizedProposals,
      dependencySnapshot,
      warnings: detected.warnings,
    };
  }

  async reviewScopeProposals(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      decisions: readonly ScopeDecisionInput[];
      versionDescription?: string;
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    newVersion?: BriefVersion;
    dependencySnapshot: DependencyImpactSnapshot;
  }> {
    const project = await this.assertAccess(user.id, projectId, true);
    const scopeState = await this.listScopeState(user.id, projectId);
    const activeBaseline = scopeState.activeBaseline;
    if (!activeBaseline) {
      throw new StoreError(
        'BAD_REQUEST',
        'No active approved baseline found for this project.',
        400,
      );
    }

    const versions = await this.listVersions(user.id, project.id);
    const latestVersion =
      versions[0] ?? versions.find((v) => v.id === activeBaseline.sourceVersionId);
    if (!latestVersion) {
      throw new StoreError('NOT_FOUND', 'Base brief version not found.', 404);
    }

    let reviewOutcome;
    try {
      reviewOutcome = computeScopeProposalReview({
        projectId: project.id,
        baseline: activeBaseline,
        baseVersion: latestVersion,
        currentProposals: scopeState.proposals,
        decisions: input.decisions,
        actorId: user.id,
        actorName: user.displayName,
      });
    } catch (err) {
      if (err instanceof ConflictApprovalBlockedError) {
        throw new StoreError('CONFLICT', err.message, 409);
      }
      throw err;
    }

    if (!reviewOutcome.ok) {
      throw new StoreError(reviewOutcome.code, reviewOutcome.message, reviewOutcome.status);
    }

    const decidedIds = new Set(input.decisions.map((d) => d.proposalId));
    for (const updated of reviewOutcome.updatedProposals) {
      if (!decidedIds.has(updated.id)) continue;
      await this.db
        .from('scope_change_proposals')
        .update({
          review_status: updated.reviewStatus,
          review_note: updated.reviewNote ?? null,
          reviewed_by: user.id,
          reviewed_at: updated.reviewedAt ?? new Date().toISOString(),
        })
        .eq('id', updated.id);
    }

    if (reviewOutcome.auditRecords.length > 0) {
      await this.db.from('approval_records').insert(
        reviewOutcome.auditRecords.map((a) => ({
          project_id: a.projectId,
          target_type: a.targetType,
          target_id: a.targetId,
          decision: a.decision,
          note: a.note ?? null,
          decided_by: user.id,
          decided_at: a.decidedAt,
        })),
      );
    }

    let newVersion: BriefVersion | undefined;
    if (reviewOutcome.appliedCount > 0) {
      newVersion = await this.createVersion(user, project.id, {
        analysisId: latestVersion.analysisId,
        parentVersionId: latestVersion.id,
        description:
          input.versionDescription?.trim() ||
          `Scope review: applied ${reviewOutcome.appliedCount} approved change(s)`,
        approvalStatus: 'approved',
        briefSnapshot: reviewOutcome.nextBrief,
        requirementSnapshot: reviewOutcome.nextRequirements,
        missingSnapshot: reviewOutcome.nextMissingDecisions,
        conflictSnapshot: reviewOutcome.nextConflicts,
      });
    }

    const activeProps = reviewOutcome.updatedProposals.filter(
      (p) => p.baselineId === activeBaseline.id,
    );
    const rawSnapshot = buildDependencyImpactSnapshot({
      projectId: project.id,
      baseline: activeBaseline,
      proposals: activeProps,
    });
    const dependencySnapshot: DependencyImpactSnapshot = {
      ...rawSnapshot,
      id: rawSnapshot.id.startsWith('dep-') ? rawSnapshot.id.slice(4) : rawSnapshot.id,
    };
    await this.db.from('scope_dependency_snapshots').insert({
      id: dependencySnapshot.id,
      project_id: dependencySnapshot.projectId,
      baseline_id: dependencySnapshot.baselineId ?? null,
      nodes: dependencySnapshot.nodes,
      edges: dependencySnapshot.edges,
      affected_requirement_ids: dependencySnapshot.affectedRequirementIds,
      broken_dependency_ids: dependencySnapshot.brokenDependencyIds,
      unresolved_dependency_ids: dependencySnapshot.unresolvedDependencyIds,
      created_at: dependencySnapshot.createdAt,
    });

    await this.appendActivity(project.id, user.displayName, 'scope_proposal_reviewed', {
      actorId: user.id,
      entityId: newVersion?.id ?? activeBaseline.id,
      metadata: {
        approved: reviewOutcome.appliedCount,
        rejected: reviewOutcome.rejectedCount,
        clarification: reviewOutcome.clarificationCount,
      },
    });

    return {
      proposals: reviewOutcome.updatedProposals,
      newVersion,
      dependencySnapshot,
    };
  }

  private async appendDbNotification(
    userId: string,
    projectId: string | undefined,
    category: NotificationCategory,
    title: string,
    message: string,
    dedupKey: string,
  ): Promise<void> {
    await this.db.from('workspace_notifications').upsert(
      {
        user_id: userId,
        project_id: projectId ?? null,
        category,
        title,
        message,
        read: false,
        dedup_key: dedupKey,
      },
      { onConflict: 'user_id,dedup_key', ignoreDuplicates: true },
    );
  }

  async listSpecifications(userId: string, projectId: string): Promise<SpecificationDocument[]> {
    await this.assertAccess(userId, projectId, false);
    const { data } = await this.db
      .from('project_specifications')
      .select('*')
      .eq('project_id', projectId)
      .order('updated_at', { ascending: false });
    return ((data ?? []) as Record<string, unknown>[]).map(mapSpecificationRow);
  }

  async createSpecification(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      docType: SpecificationDocType;
      title?: string;
      sourceVersionId?: string;
      baselineId?: string;
    },
  ): Promise<SpecificationDocument> {
    const project = await this.assertAccess(user.id, projectId, true);
    const [versions, scopeState, analysesRes] = await Promise.all([
      this.listVersions(user.id, projectId),
      this.listScopeState(user.id, projectId),
      this.db
        .from('analyses')
        .select('*')
        .eq('project_id', projectId)
        .order('updated_at', { ascending: false })
        .limit(1),
    ]);

    const version = input.sourceVersionId
      ? versions.find((v) => v.id === input.sourceVersionId)
      : versions[0];
    const baseline = input.baselineId
      ? scopeState.baselines.find((b) => b.id === input.baselineId)
      : scopeState.activeBaseline;
    const latestAnalysisRow = (analysesRes.data ?? [])[0] as Record<string, unknown> | undefined;
    const latestAnalysis = latestAnalysisRow ? this.mapAnalysis(latestAnalysisRow) : undefined;

    const spec = generateSpecificationDocument({
      id: randomUUID(),
      project,
      docType: input.docType,
      title: input.title,
      version: version ?? null,
      baseline: baseline ?? null,
      requirements: latestAnalysis?.result.requirements,
      missingDecisions: latestAnalysis?.result.missingDecisions,
      questions: latestAnalysis?.result.questions,
      createdBy: user.id,
    });

    const { data: inserted, error } = await this.db
      .from('project_specifications')
      .insert({
        id: spec.id,
        project_id: spec.projectId,
        baseline_id: spec.baselineId ?? null,
        source_version_number: spec.sourceVersionNumber ?? null,
        doc_type: spec.docType,
        title: spec.title,
        version_number: spec.versionNumber,
        status: spec.status,
        sections: spec.sections,
        user_stories: spec.userStories,
        missing_info_warnings: spec.missingInfoWarnings,
        clarification_questions: spec.clarificationQuestions,
        revisions: spec.revisions,
        created_by: user.id,
        created_at: spec.createdAt,
        updated_at: spec.updatedAt,
      })
      .select('*')
      .single();

    if (error || !inserted) {
      throw new Error(error?.message ?? 'Failed to save generated specification.');
    }

    await this.appendActivity(projectId, user.displayName, 'specification_generated', {
      actorId: user.id,
      entityId: spec.id,
      metadata: { docType: spec.docType },
    });
    return mapSpecificationRow(inserted as Record<string, unknown>);
  }

  async updateSpecification(
    user: AuthenticatedUser,
    specId: string,
    patch: {
      title?: string;
      status?: 'draft' | 'approved';
      sections?: SpecificationDocument['sections'];
      userStories?: SpecificationDocument['userStories'];
      revisionSummary?: string;
    },
  ): Promise<SpecificationDocument> {
    const { data: row } = await this.db
      .from('project_specifications')
      .select('*')
      .eq('id', specId)
      .maybeSingle();
    if (!row) {
      throw new StoreError('NOT_FOUND', 'Specification not found.', 404);
    }
    const existing = mapSpecificationRow(row as Record<string, unknown>);
    await this.assertAccess(user.id, existing.projectId, true);

    const now = new Date().toISOString();
    const nextVersionNumber = existing.versionNumber + 1;
    const nextSections = patch.sections ?? existing.sections;
    const nextStories = patch.userStories ?? existing.userStories;
    const nextRevisions = [
      ...existing.revisions,
      {
        versionNumber: nextVersionNumber,
        summary: patch.revisionSummary?.trim() || `Saved revision v${nextVersionNumber}`,
        sections: nextSections,
        userStories: nextStories,
        createdBy: user.id,
        createdAt: now,
      },
    ];

    const { data: updatedRow, error } = await this.db
      .from('project_specifications')
      .update({
        title: patch.title?.trim() || existing.title,
        status: patch.status ?? existing.status,
        version_number: nextVersionNumber,
        sections: nextSections,
        user_stories: nextStories,
        revisions: nextRevisions,
        updated_at: now,
      })
      .eq('id', specId)
      .select('*')
      .single();

    if (error || !updatedRow) {
      throw new Error(error?.message ?? 'Failed to update specification.');
    }

    await this.appendActivity(existing.projectId, user.displayName, 'specification_updated', {
      actorId: user.id,
      entityId: specId,
      metadata: { versionNumber: nextVersionNumber },
    });
    return mapSpecificationRow(updatedRow as Record<string, unknown>);
  }

  async deleteSpecification(user: AuthenticatedUser, specId: string): Promise<void> {
    const { data: row } = await this.db
      .from('project_specifications')
      .select('id, project_id')
      .eq('id', specId)
      .maybeSingle();
    if (!row) {
      throw new StoreError('NOT_FOUND', 'Specification not found.', 404);
    }
    await this.assertAccess(user.id, String(row.project_id), true);
    await this.db.from('project_specifications').delete().eq('id', specId);
  }

  async listDocuments(userId: string, projectId: string) {
    const project = await this.assertAccess(userId, projectId, false);
    const [docsRes, verRes, scopeState] = await Promise.all([
      this.db
        .from('project_documents')
        .select('*')
        .eq('project_id', projectId)
        .order('updated_at', { ascending: false }),
      this.db
        .from('project_document_versions')
        .select('*')
        .eq('project_id', projectId)
        .order('version_number', { ascending: true }),
      this.listScopeState(userId, projectId),
    ]);

    const verMap = new Map<string, Record<string, unknown>[]>();
    for (const v of (verRes.data ?? []) as Record<string, unknown>[]) {
      const did = String(v.document_id);
      const list = verMap.get(did) ?? [];
      list.push(v);
      verMap.set(did, list);
    }

    const docs = ((docsRes.data ?? []) as Record<string, unknown>[]).map((d) =>
      mapDocumentRow(d, verMap.get(String(d.id)) ?? []),
    );
    const multi = analyzeMultipleDocuments({
      documents: docs,
      projectType: project.projectType,
      activeBaseline: scopeState.activeBaseline,
    });
    return {
      documents: docs,
      crossDocumentFindings: multi.findings,
      totalContradictions: multi.totalContradictions,
    };
  }

  async uploadDocument(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      documentId?: string;
      fileName: string;
      mimeType?: string;
      bytes: Uint8Array;
      ocrProvider?: PdfOcrProvider | null;
      ocrDpi?: number;
      ocrTimeoutMs?: number;
      ocrMaxPages?: number;
    },
  ): Promise<ProjectDocument> {
    const project = await this.assertAccess(user.id, projectId, true);
    const parsed = await parseUploadedDocument({
      fileName: input.fileName,
      mimeType: input.mimeType,
      bytes: input.bytes,
      ocrProvider: input.ocrProvider,
      ocrDpi: input.ocrDpi,
      ocrTimeoutMs: input.ocrTimeoutMs,
      ocrMaxPages: input.ocrMaxPages,
    });
    const rawAnalysis = analyzeRequest(parsed.extractedText, project.projectType);
    const analyzed = applyOcrConfidenceSafeguards(
      rawAnalysis,
      parsed.segments,
      parsed.extractionMetadata,
    );
    const now = new Date().toISOString();

    if (input.documentId) {
      const { data: docRow } = await this.db
        .from('project_documents')
        .select('*')
        .eq('id', input.documentId)
        .maybeSingle();
      if (!docRow) {
        throw new StoreError('NOT_FOUND', 'Target document not found.', 404);
      }
      if (String(docRow.project_id) !== projectId) {
        throw new StoreError('FORBIDDEN', 'Document does not belong to this project.', 403);
      }

      const nextVersion = Number(docRow.current_version) + 1;
      await this.db.from('project_document_versions').insert({
        document_id: input.documentId,
        project_id: projectId,
        version_number: nextVersion,
        file_name: parsed.sanitizedFileName,
        file_hash: parsed.fileHash,
        extracted_text: parsed.extractedText,
        segments: parsed.segments,
        page_count: parsed.pageCount ?? null,
        heading_count: parsed.headingCount ?? null,
        email_meta: parsed.emailMeta ?? null,
        extraction_metadata: parsed.extractionMetadata ?? null,
        uploaded_by: user.id,
        uploaded_at: now,
      });

      const { data: updatedDoc, error } = await this.db
        .from('project_documents')
        .update({
          file_name: input.fileName,
          sanitized_file_name: parsed.sanitizedFileName,
          format: parsed.format,
          mime_type: parsed.mimeType,
          size_bytes: parsed.sizeBytes,
          current_version: nextVersion,
          analysis_summary: analyzed,
          requirement_ids: analyzed.requirements.map((r) => r.id),
          contradictions_count: analyzed.conflicts?.length ?? 0,
          updated_at: now,
        })
        .eq('id', input.documentId)
        .select('*')
        .single();
      if (error || !updatedDoc) {
        throw new Error(error?.message ?? 'Failed to update document revision.');
      }

      const { data: vers } = await this.db
        .from('project_document_versions')
        .select('*')
        .eq('document_id', input.documentId);
      await this.appendActivity(projectId, user.displayName, 'document_uploaded', {
        actorId: user.id,
        entityId: input.documentId,
        metadata: { version: nextVersion, format: parsed.format },
      });
      await this.appendDbNotification(
        user.id,
        projectId,
        'document_analysis',
        `Analyzed ${parsed.sanitizedFileName} (v${nextVersion})`,
        `Extracted ${analyzed.requirements.length} finding(s).`,
        `doc-${input.documentId}-v${nextVersion}`,
      );
      return mapDocumentRow(
        updatedDoc as Record<string, unknown>,
        (vers ?? []) as Record<string, unknown>[],
      );
    }

    const docId = randomUUID();
    const { data: insertedDoc, error: docErr } = await this.db
      .from('project_documents')
      .insert({
        id: docId,
        project_id: projectId,
        file_name: input.fileName,
        sanitized_file_name: parsed.sanitizedFileName,
        format: parsed.format,
        mime_type: parsed.mimeType,
        size_bytes: parsed.sizeBytes,
        current_version: 1,
        analysis_summary: analyzed,
        requirement_ids: analyzed.requirements.map((r) => r.id),
        contradictions_count: analyzed.conflicts?.length ?? 0,
        created_by: user.id,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();
    if (docErr || !insertedDoc) {
      throw new Error(docErr?.message ?? 'Failed to persist uploaded document.');
    }

    const { data: verRow } = await this.db
      .from('project_document_versions')
      .insert({
        document_id: docId,
        project_id: projectId,
        version_number: 1,
        file_name: parsed.sanitizedFileName,
        file_hash: parsed.fileHash,
        extracted_text: parsed.extractedText,
        segments: parsed.segments,
        page_count: parsed.pageCount ?? null,
        heading_count: parsed.headingCount ?? null,
        email_meta: parsed.emailMeta ?? null,
        extraction_metadata: parsed.extractionMetadata ?? null,
        uploaded_by: user.id,
        uploaded_at: now,
      })
      .select('*')
      .single();

    await this.appendActivity(projectId, user.displayName, 'document_uploaded', {
      actorId: user.id,
      entityId: docId,
      metadata: { version: 1, format: parsed.format },
    });
    await this.appendDbNotification(
      user.id,
      projectId,
      'document_analysis',
      `Ingested ${parsed.sanitizedFileName}`,
      `Parsed ${parsed.format.toUpperCase()} document cleanly.`,
      `doc-${docId}-v1`,
    );
    return mapDocumentRow(
      insertedDoc as Record<string, unknown>,
      verRow ? [verRow as Record<string, unknown>] : [],
    );
  }

  async deleteDocument(user: AuthenticatedUser, documentId: string): Promise<void> {
    const { data: docRow } = await this.db
      .from('project_documents')
      .select('id, project_id')
      .eq('id', documentId)
      .maybeSingle();
    if (!docRow) {
      throw new StoreError('NOT_FOUND', 'Document not found.', 404);
    }
    const projectId = String(docRow.project_id);
    await this.assertAccess(user.id, projectId, true);
    await this.db.from('project_documents').delete().eq('id', documentId);
    await this.appendActivity(projectId, user.displayName, 'document_deleted', {
      actorId: user.id,
      entityId: documentId,
    });
  }

  async listIntegrations(userId: string, projectId: string) {
    await this.assertAccess(userId, projectId, false);
    const [connRes, linkRes] = await Promise.all([
      this.db
        .from('project_integrations')
        .select(
          'id, project_id, provider, status, account_identity, permission_scope, external_resource_id, external_resource_label, sync_status, last_sync_at, error_message, notification_prefs, created_by, created_at, updated_at',
        )
        .eq('project_id', projectId),
      this.db.from('external_issue_links').select('*').eq('project_id', projectId),
    ]);
    return {
      connections: ((connRes.data ?? []) as Record<string, unknown>[]).map(mapIntegrationRow),
      issueLinks: ((linkRes.data ?? []) as Record<string, unknown>[]).map(mapExternalIssueLinkRow),
    };
  }

  async connectIntegration(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      provider: IntegrationProvider;
      accountIdentity: string;
      externalResourceId: string;
      externalResourceLabel?: string;
      permissionScope?: string[];
      secretToken: string;
      notificationPrefs?: SlackNotificationPrefs;
    },
  ): Promise<IntegrationConnection> {
    await this.assertAccess(user.id, projectId, true);
    const env = getServerEnv();
    const ciphertext = encryptIntegrationSecret(
      input.secretToken.trim(),
      env.INTEGRATION_ENCRYPTION_KEY,
    );
    const now = new Date().toISOString();

    const { data: row, error } = await this.db
      .from('project_integrations')
      .upsert(
        {
          project_id: projectId,
          provider: input.provider,
          status: 'connected',
          account_identity: input.accountIdentity.trim(),
          permission_scope: input.permissionScope ?? ['issues:write', 'issues:read'],
          external_resource_id: input.externalResourceId.trim(),
          external_resource_label: input.externalResourceLabel?.trim() ?? null,
          token_ciphertext: ciphertext,
          sync_status: 'idle',
          error_message: null,
          notification_prefs: input.notificationPrefs ?? null,
          created_by: user.id,
          updated_at: now,
        },
        { onConflict: 'project_id,provider' },
      )
      .select(
        'id, project_id, provider, status, account_identity, permission_scope, external_resource_id, external_resource_label, sync_status, last_sync_at, error_message, notification_prefs, created_by, created_at, updated_at',
      )
      .single();

    if (error || !row) {
      throw new Error(error?.message ?? 'Failed to save integration configuration.');
    }

    const mapped = mapIntegrationRow(row as Record<string, unknown>);
    await this.appendActivity(projectId, user.displayName, 'integration_connected', {
      actorId: user.id,
      entityId: mapped.id,
      metadata: { provider: mapped.provider },
    });
    return mapped;
  }

  async revokeIntegration(
    user: AuthenticatedUser,
    integrationId: string,
  ): Promise<IntegrationConnection> {
    const { data: existing } = await this.db
      .from('project_integrations')
      .select('id, project_id, provider')
      .eq('id', integrationId)
      .maybeSingle();
    if (!existing) {
      throw new StoreError('NOT_FOUND', 'Integration connection not found.', 404);
    }
    const projectId = String(existing.project_id);
    await this.assertAccess(user.id, projectId, true);

    const { data: updated, error } = await this.db
      .from('project_integrations')
      .update({
        status: 'disconnected',
        token_ciphertext: null,
        sync_status: 'idle',
        updated_at: new Date().toISOString(),
      })
      .eq('id', integrationId)
      .select(
        'id, project_id, provider, status, account_identity, permission_scope, external_resource_id, external_resource_label, sync_status, last_sync_at, error_message, notification_prefs, created_by, created_at, updated_at',
      )
      .single();
    if (error || !updated) {
      throw new Error(error?.message ?? 'Failed to revoke integration.');
    }

    await this.appendActivity(projectId, user.displayName, 'integration_revoked', {
      actorId: user.id,
      entityId: integrationId,
      metadata: { provider: String(existing.provider) },
    });
    return mapIntegrationRow(updated as Record<string, unknown>);
  }

  async pushStoriesToIntegration(
    user: AuthenticatedUser,
    projectId: string,
    input: {
      integrationId: string;
      specId: string;
      storyIds: string[];
      confirmedPush: boolean;
      fetchImpl?: typeof fetch;
    },
  ): Promise<{ createdLinks: ExternalIssueLink[]; skippedDuplicates: string[] }> {
    await this.assertAccess(user.id, projectId, true);
    if (!input.confirmedPush) {
      throw new StoreError(
        'BAD_REQUEST',
        'Explicit confirmation is required before creating issues in external trackers.',
        400,
      );
    }

    const { data: connRow } = await this.db
      .from('project_integrations')
      .select('*')
      .eq('id', input.integrationId)
      .maybeSingle();
    if (!connRow || String(connRow.project_id) !== projectId || connRow.status !== 'connected') {
      throw new StoreError('BAD_REQUEST', 'Active integration connection required.', 400);
    }
    const conn = mapIntegrationRow(connRow as Record<string, unknown>);
    if (conn.provider === 'slack') {
      throw new StoreError('BAD_REQUEST', 'Slack cannot be used for issue creation.', 400);
    }

    const ciphertext =
      typeof connRow.token_ciphertext === 'string' ? connRow.token_ciphertext : null;
    if (!ciphertext) {
      throw new StoreError('CONFLICT', 'Integration credentials missing or revoked.', 409);
    }
    const secretToken = decryptIntegrationSecret(
      ciphertext,
      getServerEnv().INTEGRATION_ENCRYPTION_KEY,
    );

    const { data: specRow } = await this.db
      .from('project_specifications')
      .select('*')
      .eq('id', input.specId)
      .eq('project_id', projectId)
      .maybeSingle();
    if (!specRow) {
      throw new StoreError('NOT_FOUND', 'Specification not found.', 404);
    }
    const spec = mapSpecificationRow(specRow as Record<string, unknown>);

    const { data: existingLinks } = await this.db
      .from('external_issue_links')
      .select('source_story_id')
      .eq('integration_id', conn.id);
    const existingStorySet = new Set(
      ((existingLinks ?? []) as Array<{ source_story_id?: string }>).map((l) => l.source_story_id),
    );

    const createdLinks: ExternalIssueLink[] = [];
    const skippedDuplicates: string[] = [];

    for (const storyId of input.storyIds) {
      const story = spec.userStories.find((s) => s.storyId === storyId || s.id === storyId);
      if (!story) continue;
      if (story.approvalStatus !== 'Approved') {
        throw new StoreError(
          'CONFLICT',
          `Story ${story.storyId} is not Approved; unapproved requirements cannot be pushed automatically.`,
          409,
        );
      }
      if (existingStorySet.has(story.storyId)) {
        skippedDuplicates.push(story.storyId);
        continue;
      }

      const created = await createExternalIssueForStory({
        provider: conn.provider,
        connection: conn,
        secretToken,
        story,
        fetchImpl: input.fetchImpl,
      });

      const { data: insertedLink, error } = await this.db
        .from('external_issue_links')
        .insert({
          project_id: projectId,
          integration_id: conn.id,
          provider: conn.provider,
          source_story_id: story.storyId,
          requirement_ids: story.sourceRequirementIds,
          external_issue_key: created.externalIssueKey,
          external_issue_url: created.externalIssueUrl,
          title: created.title,
          status: created.status,
          priority: story.priority,
        })
        .select('*')
        .single();

      if (!error && insertedLink) {
        createdLinks.push(mapExternalIssueLinkRow(insertedLink as Record<string, unknown>));
      }
    }

    const now = new Date().toISOString();
    await this.db
      .from('project_integrations')
      .update({ sync_status: 'synced', last_sync_at: now, error_message: null, updated_at: now })
      .eq('id', conn.id);

    await this.appendActivity(projectId, user.displayName, 'integration_synced', {
      actorId: user.id,
      entityId: conn.id,
      metadata: { provider: conn.provider, created: createdLinks.length },
    });

    if (createdLinks.length > 0) {
      await this.appendDbNotification(
        user.id,
        projectId,
        'integration_sync',
        `Pushed ${createdLinks.length} issue(s) to ${conn.provider.toUpperCase()}`,
        `External keys: ${createdLinks.map((l) => l.externalIssueKey).join(', ')}`,
        `int-sync-${conn.id}-${createdLinks.map((l) => l.externalIssueKey).join(',')}`,
      );
    }

    return { createdLinks, skippedDuplicates };
  }

  async syncIntegrationStatuses(
    user: AuthenticatedUser,
    integrationId: string,
  ): Promise<{ connection: IntegrationConnection; issueLinks: ExternalIssueLink[] }> {
    const { data: row } = await this.db
      .from('project_integrations')
      .select(
        'id, project_id, provider, status, account_identity, permission_scope, external_resource_id, external_resource_label, sync_status, last_sync_at, error_message, notification_prefs, created_by, created_at, updated_at',
      )
      .eq('id', integrationId)
      .maybeSingle();
    if (!row) {
      throw new StoreError('NOT_FOUND', 'Integration connection not found.', 404);
    }
    const projectId = String(row.project_id);
    await this.assertAccess(user.id, projectId, true);

    const now = new Date().toISOString();
    const { data: updated } = await this.db
      .from('project_integrations')
      .update({ sync_status: 'synced', last_sync_at: now, error_message: null, updated_at: now })
      .eq('id', integrationId)
      .select(
        'id, project_id, provider, status, account_identity, permission_scope, external_resource_id, external_resource_label, sync_status, last_sync_at, error_message, notification_prefs, created_by, created_at, updated_at',
      )
      .single();
    const { data: links } = await this.db
      .from('external_issue_links')
      .select('*')
      .eq('integration_id', integrationId);

    return {
      connection: mapIntegrationRow((updated ?? row) as Record<string, unknown>),
      issueLinks: ((links ?? []) as Record<string, unknown>[]).map(mapExternalIssueLinkRow),
    };
  }

  async sendSlackUpdate(
    user: AuthenticatedUser,
    projectId: string,
    input: { eventTitle: string; summaryText: string; fetchImpl?: typeof fetch },
  ): Promise<void> {
    const project = await this.assertAccess(user.id, projectId, true);
    const { data: slackRow } = await this.db
      .from('project_integrations')
      .select('*')
      .eq('project_id', projectId)
      .eq('provider', 'slack')
      .eq('status', 'connected')
      .maybeSingle();
    if (!slackRow || typeof slackRow.token_ciphertext !== 'string') {
      throw new StoreError('BAD_REQUEST', 'No connected Slack integration for this project.', 400);
    }
    const secret = decryptIntegrationSecret(
      slackRow.token_ciphertext,
      getServerEnv().INTEGRATION_ENCRYPTION_KEY,
    );
    await sendSlackSummaryNotification({
      webhookUrlOrToken: secret,
      channelId: String(slackRow.external_resource_id),
      projectName: project.name,
      eventTitle: input.eventTitle,
      summaryText: input.summaryText,
      fetchImpl: input.fetchImpl,
    });
    const now = new Date().toISOString();
    await this.db
      .from('project_integrations')
      .update({ sync_status: 'synced', last_sync_at: now, updated_at: now })
      .eq('id', String(slackRow.id));
  }

  async listNotifications(userId: string): Promise<WorkspaceNotification[]> {
    const { data } = await this.db
      .from('workspace_notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    return ((data ?? []) as Record<string, unknown>[]).map(mapNotificationRow);
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    const { data: row } = await this.db
      .from('workspace_notifications')
      .select('id, user_id')
      .eq('id', notificationId)
      .maybeSingle();
    if (!row || String(row.user_id) !== userId) {
      throw new StoreError('NOT_FOUND', 'Notification not found.', 404);
    }
    await this.db.from('workspace_notifications').update({ read: true }).eq('id', notificationId);
  }

  async globalSearch(userId: string, query: string): Promise<GlobalSearchResult[]> {
    const accessibleProjects = await this.listProjects(userId);
    const projectIds = accessibleProjects.map((p) => p.id);
    if (projectIds.length === 0) return [];

    const [specsRes, docsRes, docVersRes, reqsRes, propsRes] = await Promise.all([
      this.db.from('project_specifications').select('*').in('project_id', projectIds),
      this.db.from('project_documents').select('*').in('project_id', projectIds),
      this.db.from('project_document_versions').select('*').in('project_id', projectIds),
      this.db
        .from('requirements')
        .select('project_id, req_id, label, source_quote')
        .in('project_id', projectIds),
      this.db
        .from('scope_change_proposals')
        .select('id, project_id, explanation, evidence_quote')
        .in('project_id', projectIds),
    ]);

    const specsByProject = new Map<string, SpecificationDocument[]>();
    for (const s of (specsRes.data ?? []) as Record<string, unknown>[]) {
      const mapped = mapSpecificationRow(s);
      const list = specsByProject.get(mapped.projectId) ?? [];
      list.push(mapped);
      specsByProject.set(mapped.projectId, list);
    }

    const verMap = new Map<string, Record<string, unknown>[]>();
    for (const v of (docVersRes.data ?? []) as Record<string, unknown>[]) {
      const did = String(v.document_id);
      const list = verMap.get(did) ?? [];
      list.push(v);
      verMap.set(did, list);
    }
    const docsByProject = new Map<string, ProjectDocument[]>();
    for (const d of (docsRes.data ?? []) as Record<string, unknown>[]) {
      const mapped = mapDocumentRow(d, verMap.get(String(d.id)) ?? []);
      const list = docsByProject.get(mapped.projectId) ?? [];
      list.push(mapped);
      docsByProject.set(mapped.projectId, list);
    }

    const reqsByProject = new Map<
      string,
      Array<{ id: string; label: string; sourceQuote: string | null }>
    >();
    for (const r of (reqsRes.data ?? []) as Record<string, unknown>[]) {
      const pid = String(r.project_id);
      const list = reqsByProject.get(pid) ?? [];
      list.push({
        id: String(r.req_id),
        label: String(r.label),
        sourceQuote: typeof r.source_quote === 'string' ? r.source_quote : null,
      });
      reqsByProject.set(pid, list);
    }

    const proposalsByProject = new Map<
      string,
      Array<{ id: string; explanation: string; evidenceQuote: string | null }>
    >();
    for (const sp of (propsRes.data ?? []) as Record<string, unknown>[]) {
      const pid = String(sp.project_id);
      const list = proposalsByProject.get(pid) ?? [];
      list.push({
        id: String(sp.id),
        explanation: String(sp.explanation),
        evidenceQuote: typeof sp.evidence_quote === 'string' ? sp.evidence_quote : null,
      });
      proposalsByProject.set(pid, list);
    }

    return executePermissionScopedSearch({
      query,
      projects: accessibleProjects,
      specsByProject,
      docsByProject,
      reqsByProject,
      proposalsByProject,
    });
  }
}

export function resolveProductionStore(): WorkspaceStore | null {
  const env = getServerEnv();
  const admin = createSupabaseAdminClient(env);
  return admin ? new SupabaseWorkspaceStore(admin) : null;
}

export function handleStoreError(
  res: { status: (code: number) => { json: (body: unknown) => void } },
  err: unknown,
): void {
  if (err instanceof StoreError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof DocumentSecurityError) {
    res.status(400).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof IntegrationSecurityError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  const errorId = `ERR-${randomUUID().slice(0, 8).toUpperCase()}`;
  console.error(JSON.stringify({ event: 'workspace_error', errorId }));
  res.status(500).json({
    error: `Workspace operation failed (${errorId}).`,
    code: 'WORKSPACE_ERROR',
    errorId,
  });
}

export interface WorkspaceHandlerDeps {
  env?: ServerEnv;
  verifier?: TokenVerifier | null;
  store?: WorkspaceStore | null;
}

export async function resolveWorkspaceContext(
  req: VercelRequest,
  res: VercelResponse,
  deps: WorkspaceHandlerDeps = {},
): Promise<{ store: WorkspaceStore; user: AuthenticatedUser } | null> {
  setNoStoreHeaders(res);

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.status(204).end();
    return null;
  }

  let env: ServerEnv;
  try {
    env = deps.env ?? getServerEnv();
  } catch {
    res.status(500).json({
      error: 'Server environment configuration is invalid.',
      code: 'SERVER_CONFIG_ERROR',
    });
    return null;
  }

  const bearerToken = extractBearerToken(req);
  if (bearerToken && bearerToken.startsWith('demo.')) {
    const demoUser = verifyDemoSessionToken(bearerToken, resolveDemoSigningSecret(env));
    if (!demoUser || !demoUser.demoPersona || !demoUser.demoSessionId) {
      res.status(401).json({
        error: 'Your demo session has expired or is invalid. Launch a fresh demo session.',
        code: 'SESSION_EXPIRED',
      });
      return null;
    }
    const demoStore =
      deps.store !== undefined && deps.store !== null
        ? deps.store
        : await getOrCreateDemoWorkspaceStore(demoUser.demoSessionId, demoUser.demoPersona);
    await demoStore.getOrCreateProfile(demoUser);
    return { store: demoStore, user: demoUser };
  }

  const store = deps.store !== undefined ? deps.store : resolveProductionStore();
  const verifier = deps.verifier !== undefined ? deps.verifier : createSupabaseTokenVerifier(env);

  if (!store) {
    res.status(503).json({
      error: 'Persistent workspace storage (Supabase) is not configured on the server.',
      code: 'WORKSPACE_UNCONFIGURED',
    });
    return null;
  }

  const user = await requireAuthenticatedUser(req, res, verifier);
  if (!user) {
    return null;
  }

  return { store, user };
}
