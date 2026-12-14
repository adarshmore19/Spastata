import { vi } from 'vitest';
import type { AuthenticatedUser } from '../../api/_auth';
import {
  buildDemoAuthUser,
  buildPopulatedDemoStore,
  resetDemoClientPortalStore,
} from '../../api/_demoStore';
import type { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { DEMO_CLIENT_PORTAL_TOKEN } from '../../rules/demoFixtures';
import { analyzeRequest } from '../../rules/analyzer';
import { parseUploadedDocument } from '../../rules/documentParser';
import { applyOcrConfidenceSafeguards, type PdfOcrProvider } from '../../rules/ocrProvider';
import { compareBriefVersions } from '../../rules/versionDiff';
import type { WorkspaceClient } from '@/services/workspaceClient';

export function createTestWorkspaceClient(
  store: InMemoryWorkspaceStore,
  user: AuthenticatedUser,
  options?: { fetchImpl?: typeof fetch; ocrProvider?: PdfOcrProvider | null },
): WorkspaceClient {
  return {
    getProfile: () => store.getOrCreateProfile(user),
    startDemoSession: async (persona) => {
      const demoUser = buildDemoAuthUser(persona, `test-demo-${persona}`);
      const seededStore = await buildPopulatedDemoStore(persona, demoUser);
      const profile = await seededStore.getOrCreateProfile(demoUser);
      return {
        token: `demo.test-${persona}`,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        profile,
        initialPortalToken: persona === 'client' ? DEMO_CLIENT_PORTAL_TOKEN : undefined,
      };
    },
    resetDemoSession: async () => {
      const profile = await store.getOrCreateProfile(user);
      if (user.demoPersona === 'client') {
        await resetDemoClientPortalStore();
      }
      return { reset: true, profile };
    },
    updateProfile: (_t, patch) => store.updateProfile(user.id, patch),
    deleteAccount: () => store.deleteAccount(user.id),
    listProjects: (_t, filters) => store.listProjects(user.id, filters),
    getProjectWorkspace: (_t, pid) => store.getProjectWorkspace(user.id, pid),
    createProject: (_t, input) => store.createProject(user, input),
    updateProject: (_t, pid, patch) => store.updateProject(user, pid, patch),
    duplicateProject: (_t, pid) => store.duplicateProject(user, pid),
    deleteProject: (_t, pid) => store.deleteProject(user, pid),
    saveAnalysis: (_t, pid, input) => store.saveAnalysis(user, pid, input),
    updateAnalysis: (_t, aid, patch) => store.updateAnalysis(user, aid, patch),
    duplicateAnalysis: (_t, aid) => store.duplicateAnalysis(user, aid),
    deleteAnalysis: (_t, aid) => store.deleteAnalysis(user, aid),
    createVersion: (_t, input) => store.createVersion(user, input.projectId, input),
    compareVersions: async (_t, pid, fromId, toId) => {
      const list = await store.listVersions(user.id, pid);
      return compareBriefVersions(
        list.find((v) => v.id === fromId)!,
        list.find((v) => v.id === toId)!,
      );
    },
    createShareLink: (_t, input) => store.createShareLink(user, input.projectId, input),
    revokeShareLink: (_t, lid) => store.revokeShareLink(user, lid),
    reviewSubmission: (_t, input) =>
      store.reviewSubmission(user, input.submissionId, input.decisions, input.versionDescription),
    listActivity: (_t, pid) => store.listActivity(user.id, pid),
    getPortal: (tok) => store.getPortalByToken(tok),
    submitPortal: async (rawToken, payload) => {
      const sub = await store.submitPortalResponse(rawToken, payload);
      return {
        submissionId: sub.id,
        status: sub.status,
        proposalCount: sub.proposals.length,
        createdAt: sub.createdAt,
      };
    },
    getScopeState: (_t, pid) => store.listScopeState(user.id, pid),
    createScopeBaseline: (_t, input) => store.createScopeBaseline(user, input.projectId, input),
    reviewScopeBaseline: (_t, input) =>
      store.reviewScopeBaseline(user, input.baselineId, {
        action: input.decision,
        note: input.note,
        confirmedApproval: input.confirmedApproval,
      }),
    analyzeScopeChange: (_t, input) => store.analyzeScopeChange(user, input.projectId, input),
    reviewScopeProposals: (_t, input) => store.reviewScopeProposals(user, input.projectId, input),
    listSpecifications: (_t, pid) => store.listSpecifications(user.id, pid),
    createSpecification: (_t, input) => store.createSpecification(user, input.projectId, input),
    updateSpecification: (_t, sid, patch) => store.updateSpecification(user, sid, patch),
    deleteSpecification: (_t, sid) => store.deleteSpecification(user, sid),
    listDocuments: (_t, pid) => store.listDocuments(user.id, pid),
    uploadDocument: (_t, input) => {
      const bin = Uint8Array.from(atob(input.contentBase64), (c) => c.charCodeAt(0));
      return store.uploadDocument(user, input.projectId, {
        documentId: input.documentId,
        fileName: input.fileName,
        mimeType: input.mimeType,
        bytes: bin,
        ocrProvider: options?.ocrProvider,
      });
    },
    ingestEphemeralPdf: async (input) => {
      const bin = Uint8Array.from(atob(input.contentBase64), (c) => c.charCodeAt(0));
      const parsed = await parseUploadedDocument({
        fileName: input.fileName,
        mimeType: input.mimeType,
        bytes: bin,
        ocrProvider: options?.ocrProvider,
      });
      const rawAnalysis = analyzeRequest(parsed.extractedText, input.projectType);
      return {
        ephemeral: true as const,
        parsed,
        analysisSummary: applyOcrConfidenceSafeguards(
          rawAnalysis,
          parsed.segments,
          parsed.extractionMetadata,
        ),
      };
    },
    deleteDocument: (_t, did) => store.deleteDocument(user, did),
    listIntegrations: (_t, pid) => store.listIntegrations(user.id, pid),
    connectIntegration: (_t, input) => store.connectIntegration(user, input.projectId, input),
    revokeIntegration: (_t, iid) => store.revokeIntegration(user, iid),
    pushStoriesToIntegration: (_t, input) =>
      store.pushStoriesToIntegration(user, input.projectId, {
        ...input,
        fetchImpl: options?.fetchImpl,
      }),
    syncIntegrationStatuses: (_t, iid) => store.syncIntegrationStatuses(user, iid),
    sendSlackUpdate: (_t, input) =>
      store.sendSlackUpdate(user, input.projectId, {
        ...input,
        fetchImpl: options?.fetchImpl ?? vi.fn(),
      }),
    listNotifications: () => store.listNotifications(user.id),
    markNotificationRead: (_t, nid) => store.markNotificationRead(user.id, nid),
    globalSearch: (_t, q) => store.globalSearch(user.id, q),
  };
}
