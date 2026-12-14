import type { ScopeDecisionInput, ScopeStateBundle } from '../../api/_scopeStore';
import type { ProjectWorkspaceDetail } from '../../api/_workspaceStore';
import type {
  ActivityEvent,
  AnalysisResult,
  BriefVersion,
  BriefVersionDiff,
  BriefVersionStatus,
  ClientPortalView,
  ClientSubmission,
  ContradictionFinding,
  CrossDocumentFinding,
  DemoPersona,
  DependencyImpactSnapshot,
  ExternalIssueLink,
  GlobalSearchResult,
  IntegrationConnection,
  IntegrationProvider,
  MissingDecision,
  Project,
  ProjectBrief,
  ProjectDocument,
  ProjectStatus,
  ProjectType,
  Requirement,
  SavedAnalysis,
  ScopeBaseline,
  ScopeChangeProposal,
  ScopeChangeSourceType,
  ShareLink,
  SharePermissions,
  SlackNotificationPrefs,
  SpecificationDocType,
  SpecificationDocument,
  UserProfile,
  WorkspaceNotification,
} from '@/lib/types';

export interface StartDemoResponse {
  token: string;
  expiresAt: string;
  profile: UserProfile;
  initialPortalToken?: string;
}

export interface ResetDemoResponse {
  reset: boolean;
  profile: UserProfile;
}

export interface WorkspaceClient {
  getProfile(accessToken: string): Promise<UserProfile>;
  startDemoSession?(persona: DemoPersona): Promise<StartDemoResponse>;
  resetDemoSession?(accessToken: string): Promise<ResetDemoResponse>;
  updateProfile(
    accessToken: string,
    patch: { displayName?: string; avatarUrl?: string | null },
  ): Promise<UserProfile>;
  deleteAccount(accessToken: string): Promise<void>;

  listProjects(
    accessToken: string,
    filters?: {
      status?: ProjectStatus | 'recent';
      search?: string;
      sort?: 'updated' | 'created' | 'name';
    },
  ): Promise<Project[]>;
  getProjectWorkspace(accessToken: string, projectId: string): Promise<ProjectWorkspaceDetail>;
  createProject(
    accessToken: string,
    input: {
      name: string;
      description: string;
      projectType: ProjectType;
      clientName?: string;
      status: ProjectStatus;
    },
  ): Promise<Project>;
  updateProject(
    accessToken: string,
    projectId: string,
    patch: {
      name?: string;
      description?: string;
      projectType?: ProjectType;
      clientName?: string | null;
      status?: ProjectStatus;
    },
  ): Promise<Project>;
  duplicateProject(accessToken: string, projectId: string): Promise<Project>;
  deleteProject(accessToken: string, projectId: string): Promise<void>;

  saveAnalysis(
    accessToken: string,
    projectId: string,
    input: { title: string; result: AnalysisResult; editableBrief?: ProjectBrief },
  ): Promise<SavedAnalysis>;
  updateAnalysis(
    accessToken: string,
    analysisId: string,
    patch: {
      title?: string;
      editableBrief?: ProjectBrief;
      result?: AnalysisResult;
      activityType?:
        | 'requirement_added'
        | 'requirement_edited'
        | 'requirement_approved'
        | 'requirement_rejected'
        | 'conflict_resolved';
      entityId?: string;
    },
  ): Promise<SavedAnalysis>;
  duplicateAnalysis(accessToken: string, analysisId: string): Promise<SavedAnalysis>;
  deleteAnalysis(accessToken: string, analysisId: string): Promise<void>;

  createVersion(
    accessToken: string,
    input: {
      projectId: string;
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
  compareVersions(
    accessToken: string,
    projectId: string,
    fromId: string,
    toId: string,
  ): Promise<BriefVersionDiff>;

  createShareLink(
    accessToken: string,
    input: {
      projectId: string;
      analysisId?: string;
      label: string;
      expiresInDays: number;
      permissions: SharePermissions;
    },
  ): Promise<{ link: ShareLink; rawToken: string }>;
  revokeShareLink(accessToken: string, linkId: string): Promise<ShareLink>;

  reviewSubmission(
    accessToken: string,
    input: {
      submissionId: string;
      versionDescription?: string;
      decisions: ReadonlyArray<{
        proposalId: string;
        decision: 'approved' | 'rejected';
        note?: string;
      }>;
    },
  ): Promise<{
    submission: ClientSubmission;
    updatedAnalysis?: SavedAnalysis;
    newVersion?: BriefVersion;
  }>;

  listActivity(accessToken: string, projectId?: string): Promise<ActivityEvent[]>;

  getPortal(rawToken: string): Promise<ClientPortalView>;
  submitPortal(
    rawToken: string,
    payload: {
      responderName: string;
      answers: ClientSubmission['answers'];
      additionalNotes: string;
      requirementDecisions: ClientSubmission['requirementDecisions'];
    },
  ): Promise<{ submissionId: string; status: string; proposalCount: number; createdAt: string }>;

  // P2: Scope Intelligence Engine
  getScopeState(accessToken: string, projectId: string): Promise<ScopeStateBundle>;
  createScopeBaseline(
    accessToken: string,
    input: {
      projectId: string;
      sourceVersionId: string;
      name: string;
      scopeInclusions?: string[];
      scopeExclusions?: string[];
      approveImmediately?: boolean;
      confirmedApproval?: boolean;
    },
  ): Promise<ScopeBaseline>;
  reviewScopeBaseline(
    accessToken: string,
    input: {
      baselineId: string;
      decision: 'approve' | 'reject';
      note?: string;
      confirmedApproval?: boolean;
    },
  ): Promise<ScopeBaseline>;
  analyzeScopeChange(
    accessToken: string,
    input: {
      projectId: string;
      baselineId?: string;
      incomingText: string;
      sourceType: ScopeChangeSourceType;
      sourceId?: string;
      sourceLabel?: string;
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    dependencySnapshot: DependencyImpactSnapshot;
    warnings: string[];
  }>;
  reviewScopeProposals(
    accessToken: string,
    input: {
      projectId: string;
      decisions: readonly ScopeDecisionInput[];
      versionDescription?: string;
    },
  ): Promise<{
    proposals: ScopeChangeProposal[];
    newVersion?: BriefVersion;
    dependencySnapshot: DependencyImpactSnapshot;
  }>;

  // P3–P6: Specifications, Documents, Integrations, Notifications & Global Search
  listSpecifications(accessToken: string, projectId: string): Promise<SpecificationDocument[]>;
  createSpecification(
    accessToken: string,
    input: {
      projectId: string;
      docType: SpecificationDocType;
      title?: string;
      sourceVersionId?: string;
      baselineId?: string;
    },
  ): Promise<SpecificationDocument>;
  updateSpecification(
    accessToken: string,
    specId: string,
    patch: {
      title?: string;
      status?: 'draft' | 'approved';
      sections?: SpecificationDocument['sections'];
      userStories?: SpecificationDocument['userStories'];
      revisionSummary?: string;
    },
  ): Promise<SpecificationDocument>;
  deleteSpecification(accessToken: string, specId: string): Promise<void>;

  listDocuments(
    accessToken: string,
    projectId: string,
  ): Promise<{
    documents: ProjectDocument[];
    crossDocumentFindings: CrossDocumentFinding[];
    totalContradictions: number;
  }>;
  uploadDocument(
    accessToken: string,
    input: {
      projectId: string;
      documentId?: string;
      fileName: string;
      mimeType?: string;
      contentBase64: string;
    },
  ): Promise<ProjectDocument>;
  ingestEphemeralPdf?(input: {
    projectType: ProjectType;
    fileName: string;
    mimeType?: string;
    contentBase64: string;
  }): Promise<{
    ephemeral: true;
    parsed: import('@rules/documentParser').ParsedDocumentOutput;
    analysisSummary: AnalysisResult;
  }>;
  deleteDocument(accessToken: string, documentId: string): Promise<void>;

  listIntegrations(
    accessToken: string,
    projectId: string,
  ): Promise<{ connections: IntegrationConnection[]; issueLinks: ExternalIssueLink[] }>;
  connectIntegration(
    accessToken: string,
    input: {
      projectId: string;
      provider: IntegrationProvider;
      accountIdentity: string;
      externalResourceId: string;
      externalResourceLabel?: string;
      permissionScope?: string[];
      secretToken: string;
      notificationPrefs?: SlackNotificationPrefs;
    },
  ): Promise<IntegrationConnection>;
  revokeIntegration(accessToken: string, integrationId: string): Promise<IntegrationConnection>;
  pushStoriesToIntegration(
    accessToken: string,
    input: {
      projectId: string;
      integrationId: string;
      specId: string;
      storyIds: string[];
      confirmedPush: boolean;
    },
  ): Promise<{ createdLinks: ExternalIssueLink[]; skippedDuplicates: string[] }>;
  syncIntegrationStatuses(
    accessToken: string,
    integrationId: string,
  ): Promise<{ connection: IntegrationConnection; issueLinks: ExternalIssueLink[] }>;
  sendSlackUpdate(
    accessToken: string,
    input: { projectId: string; eventTitle: string; summaryText: string },
  ): Promise<void>;

  listNotifications(accessToken: string): Promise<WorkspaceNotification[]>;
  markNotificationRead(accessToken: string, notificationId: string): Promise<void>;
  globalSearch(accessToken: string, query: string): Promise<GlobalSearchResult[]>;
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.error || `Workspace request failed (${res.status}).`);
  }
  return payload;
}

export const apiWorkspaceClient: WorkspaceClient = {
  async getProfile(token) {
    const data = await apiRequest<{ profile: UserProfile }>('/api/auth', { token });
    return data.profile;
  },
  async startDemoSession(persona) {
    return apiRequest<StartDemoResponse>('/api/auth', {
      method: 'POST',
      body: { action: 'start_demo', persona },
    });
  },
  async resetDemoSession(token) {
    return apiRequest<ResetDemoResponse>('/api/auth', {
      method: 'POST',
      token,
      body: { action: 'reset_demo' },
    });
  },
  async updateProfile(token, patch) {
    const data = await apiRequest<{ profile: UserProfile }>('/api/auth', {
      method: 'PATCH',
      token,
      body: patch,
    });
    return data.profile;
  },
  async deleteAccount(token) {
    await apiRequest('/api/auth', { method: 'DELETE', token });
  },

  async listProjects(token, filters = {}) {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.search) params.set('search', filters.search);
    if (filters.sort) params.set('sort', filters.sort);
    const qs = params.toString();
    const data = await apiRequest<{ projects: Project[] }>(`/api/projects${qs ? `?${qs}` : ''}`, {
      token,
    });
    return data.projects;
  },
  async getProjectWorkspace(token, projectId) {
    return apiRequest<ProjectWorkspaceDetail>(`/api/projects?id=${encodeURIComponent(projectId)}`, {
      token,
    });
  },
  async createProject(token, input) {
    const data = await apiRequest<{ project: Project }>('/api/projects', {
      method: 'POST',
      token,
      body: input,
    });
    return data.project;
  },
  async updateProject(token, projectId, patch) {
    const data = await apiRequest<{ project: Project }>(
      `/api/projects?id=${encodeURIComponent(projectId)}`,
      { method: 'PATCH', token, body: patch },
    );
    return data.project;
  },
  async duplicateProject(token, projectId) {
    const data = await apiRequest<{ project: Project }>('/api/projects', {
      method: 'POST',
      token,
      body: { action: 'duplicate', projectId },
    });
    return data.project;
  },
  async deleteProject(token, projectId) {
    await apiRequest(`/api/projects?id=${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
      token,
    });
  },

  async saveAnalysis(token, projectId, input) {
    const data = await apiRequest<{ analysis: SavedAnalysis }>('/api/analyses', {
      method: 'POST',
      token,
      body: { projectId, ...input },
    });
    return data.analysis;
  },
  async updateAnalysis(token, analysisId, patch) {
    const data = await apiRequest<{ analysis: SavedAnalysis }>(
      `/api/analyses?id=${encodeURIComponent(analysisId)}`,
      { method: 'PATCH', token, body: patch },
    );
    return data.analysis;
  },
  async duplicateAnalysis(token, analysisId) {
    const data = await apiRequest<{ analysis: SavedAnalysis }>('/api/analyses', {
      method: 'POST',
      token,
      body: { action: 'duplicate', analysisId },
    });
    return data.analysis;
  },
  async deleteAnalysis(token, analysisId) {
    await apiRequest(`/api/analyses?id=${encodeURIComponent(analysisId)}`, {
      method: 'DELETE',
      token,
    });
  },

  async createVersion(token, input) {
    const data = await apiRequest<{ version: BriefVersion }>('/api/versions', {
      method: 'POST',
      token,
      body: input,
    });
    return data.version;
  },
  async compareVersions(token, projectId, fromId, toId) {
    const qs = new URLSearchParams({ projectId, from: fromId, to: toId }).toString();
    const data = await apiRequest<{ diff: BriefVersionDiff }>(`/api/versions?${qs}`, { token });
    return data.diff;
  },

  async createShareLink(token, input) {
    return apiRequest<{ link: ShareLink; rawToken: string }>('/api/share', {
      method: 'POST',
      token,
      body: input,
    });
  },
  async revokeShareLink(token, linkId) {
    const data = await apiRequest<{ link: ShareLink }>(
      `/api/share?id=${encodeURIComponent(linkId)}`,
      { method: 'DELETE', token },
    );
    return data.link;
  },

  async reviewSubmission(token, input) {
    return apiRequest('/api/analyses', {
      method: 'POST',
      token,
      body: { action: 'review_submission', ...input },
    });
  },

  async listActivity(token, projectId) {
    const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    const data = await apiRequest<{ events: ActivityEvent[] }>(`/api/activity${qs}`, { token });
    return data.events;
  },

  async getPortal(rawToken) {
    const data = await apiRequest<{ portal: ClientPortalView }>(
      `/api/portal?token=${encodeURIComponent(rawToken)}`,
    );
    return data.portal;
  },
  async submitPortal(rawToken, payload) {
    return apiRequest(`/api/portal?token=${encodeURIComponent(rawToken)}`, {
      method: 'POST',
      body: payload,
    });
  },

  async getScopeState(token, projectId) {
    const data = await apiRequest<{ scopeState: ScopeStateBundle }>(
      `/api/scope?projectId=${encodeURIComponent(projectId)}`,
      { token },
    );
    return data.scopeState;
  },
  async createScopeBaseline(token, input) {
    const data = await apiRequest<{ baseline: ScopeBaseline }>('/api/scope', {
      method: 'POST',
      token,
      body: { action: 'create_baseline', ...input },
    });
    return data.baseline;
  },
  async reviewScopeBaseline(token, input) {
    const data = await apiRequest<{ baseline: ScopeBaseline }>('/api/scope', {
      method: 'POST',
      token,
      body: { action: 'review_baseline', ...input },
    });
    return data.baseline;
  },
  async analyzeScopeChange(token, input) {
    return apiRequest('/api/scope', {
      method: 'POST',
      token,
      body: { action: 'analyze_change', ...input },
    });
  },
  async reviewScopeProposals(token, input) {
    return apiRequest('/api/scope', {
      method: 'POST',
      token,
      body: { action: 'review_proposals', ...input },
    });
  },

  async listSpecifications(token, projectId) {
    const data = await apiRequest<{ specifications: SpecificationDocument[] }>(
      `/api/specs?projectId=${encodeURIComponent(projectId)}`,
      { token },
    );
    return data.specifications;
  },
  async createSpecification(token, input) {
    const data = await apiRequest<{ specification: SpecificationDocument }>('/api/specs', {
      method: 'POST',
      token,
      body: input,
    });
    return data.specification;
  },
  async updateSpecification(token, specId, patch) {
    const data = await apiRequest<{ specification: SpecificationDocument }>(
      `/api/specs?id=${encodeURIComponent(specId)}`,
      { method: 'PATCH', token, body: patch },
    );
    return data.specification;
  },
  async deleteSpecification(token, specId) {
    await apiRequest(`/api/specs?id=${encodeURIComponent(specId)}`, {
      method: 'DELETE',
      token,
    });
  },

  async listDocuments(token, projectId) {
    return apiRequest(`/api/documents?projectId=${encodeURIComponent(projectId)}`, { token });
  },
  async uploadDocument(token, input) {
    const data = await apiRequest<{ document: ProjectDocument }>('/api/documents', {
      method: 'POST',
      token,
      body: input,
    });
    return data.document;
  },
  async ingestEphemeralPdf(input) {
    return apiRequest('/api/documents', {
      method: 'POST',
      body: { mode: 'ephemeral_pdf_ingest', ...input },
    });
  },
  async deleteDocument(token, documentId) {
    await apiRequest(`/api/documents?id=${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
      token,
    });
  },

  async listIntegrations(token, projectId) {
    return apiRequest(`/api/integrations?projectId=${encodeURIComponent(projectId)}`, { token });
  },
  async connectIntegration(token, input) {
    const data = await apiRequest<{ connection: IntegrationConnection }>('/api/integrations', {
      method: 'POST',
      token,
      body: { action: 'connect', ...input },
    });
    return data.connection;
  },
  async revokeIntegration(token, integrationId) {
    const data = await apiRequest<{ connection: IntegrationConnection }>('/api/integrations', {
      method: 'POST',
      token,
      body: { action: 'revoke', integrationId },
    });
    return data.connection;
  },
  async pushStoriesToIntegration(token, input) {
    return apiRequest('/api/integrations', {
      method: 'POST',
      token,
      body: { action: 'push_stories', ...input },
    });
  },
  async syncIntegrationStatuses(token, integrationId) {
    return apiRequest('/api/integrations', {
      method: 'POST',
      token,
      body: { action: 'sync_statuses', integrationId },
    });
  },
  async sendSlackUpdate(token, input) {
    await apiRequest('/api/integrations', {
      method: 'POST',
      token,
      body: { action: 'notify_slack', ...input },
    });
  },
  async listNotifications(token) {
    const data = await apiRequest<{ notifications: WorkspaceNotification[] }>(
      '/api/integrations?action=notifications',
      { token },
    );
    return data.notifications;
  },
  async markNotificationRead(token, notificationId) {
    await apiRequest('/api/integrations', {
      method: 'POST',
      token,
      body: { action: 'mark_notification_read', notificationId },
    });
  },
  async globalSearch(token, query) {
    const data = await apiRequest<{ results: GlobalSearchResult[] }>(
      `/api/integrations?action=search&q=${encodeURIComponent(query)}`,
      { token },
    );
    return data.results;
  },
};
