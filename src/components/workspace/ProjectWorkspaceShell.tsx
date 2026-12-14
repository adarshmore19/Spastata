import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CheckSquare,
  Compass,
  Copy,
  FileCode2,
  FileText,
  FileUp,
  FolderOpen,
  GitBranch,
  HelpCircle,
  LayoutDashboard,
  MessageSquare,
  PlugZap,
  Save,
  Settings,
  Trash2,
} from 'lucide-react';
import type { ProjectWorkspaceDetail } from '../../../api/_workspaceStore';
import { AnalysisWorkspace } from '@/components/analysis/AnalysisWorkspace';
import { BriefEditor } from '@/components/brief/BriefEditor';
import { DeliverablesChecklist } from '@/components/brief/DeliverablesChecklist';
import { ExportMenu } from '@/components/brief/ExportMenu';
import { ClientQuestions } from '@/components/questions/ClientQuestions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { buildBriefFromAnalysis, deriveDeliverablesFromAnalysis } from '@/lib/briefBuilder';
import type {
  ApprovalStatus,
  BriefVersion,
  ConflictResolutionStatus,
  DeliverableItem,
  ProjectBrief,
  ProjectStatus,
  ProjectType,
  Requirement,
  SavedAnalysis,
  SharePermissions,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import type { WorkspaceClient } from '@/services/workspaceClient';
import { buildTrustSummary } from '@rules/traceability';
import { ActivityTimelinePanel } from './ActivityTimelinePanel';
import { ClientSubmissionsPanel } from './ClientSubmissionsPanel';
import { ProjectSettingsPanel } from './ProjectSettingsPanel';
import { ShareLinksPanel } from './ShareLinksPanel';
import { VersionHistoryPanel } from './VersionHistoryPanel';

const ScopeIntelligenceDashboard = lazy(() =>
  import('./scope/ScopeIntelligenceDashboard').then((m) => ({
    default: m.ScopeIntelligenceDashboard,
  })),
);
const SpecificationStudioPanel = lazy(() =>
  import('./specs/SpecificationStudioPanel').then((m) => ({
    default: m.SpecificationStudioPanel,
  })),
);
const DocumentIntelligencePanel = lazy(() =>
  import('./documents/DocumentIntelligencePanel').then((m) => ({
    default: m.DocumentIntelligencePanel,
  })),
);
const IntegrationsPanel = lazy(() =>
  import('./integrations/IntegrationsPanel').then((m) => ({
    default: m.IntegrationsPanel,
  })),
);

export type ProjectSubTab =
  | 'overview'
  | 'scope'
  | 'specs'
  | 'documents'
  | 'integrations'
  | 'analysis'
  | 'brief'
  | 'deliverables'
  | 'questions'
  | 'versions'
  | 'collaboration'
  | 'activity'
  | 'settings';

interface ProjectWorkspaceShellProps {
  projectId: string;
  accessToken: string;
  workspaceClient: WorkspaceClient;
  initialSubTab?: ProjectSubTab;
  onBackToProjects: () => void;
  onProjectDeleted: () => void;
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

export function ProjectWorkspaceShell({
  projectId,
  accessToken,
  workspaceClient,
  initialSubTab = 'overview',
  onBackToProjects,
  onProjectDeleted,
  onNotify,
}: ProjectWorkspaceShellProps) {
  const [detail, setDetail] = useState<ProjectWorkspaceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<ProjectSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(null);
  const [draftReqs, setDraftReqs] = useState<Requirement[]>([]);
  const [draftBrief, setDraftBrief] = useState<ProjectBrief | null>(null);
  const [draftDeliverables, setDraftDeliverables] = useState<DeliverableItem[]>([]);
  const [activeReqId, setActiveReqId] = useState<string | null>(null);
  const [savingEdits, setSavingEdits] = useState(false);

  const hydrateAnalysisIntoDraft = useCallback((ana: SavedAnalysis | undefined) => {
    if (!ana) {
      setActiveAnalysisId(null);
      setDraftReqs([]);
      setDraftBrief(null);
      setDraftDeliverables([]);
      setActiveReqId(null);
      return;
    }
    setActiveAnalysisId(ana.id);
    setDraftReqs(ana.result.requirements);
    setDraftBrief(ana.editableBrief);
    setDraftDeliverables(
      deriveDeliverablesFromAnalysis(ana.result.requirements, ana.result.missingDecisions),
    );
    setActiveReqId(ana.result.requirements[0]?.id ?? null);
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = await workspaceClient.getProjectWorkspace(accessToken, projectId);
      setDetail(loaded);
      const selected = loaded.analyses.find((a) => a.id === activeAnalysisId) ?? loaded.analyses[0];
      hydrateAnalysisIntoDraft(selected);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project workspace.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, activeAnalysisId, hydrateAnalysisIntoDraft, projectId, workspaceClient]);

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, accessToken]);

  const activeAnalysis = detail?.analyses.find((a) => a.id === activeAnalysisId) ?? null;

  function handleSelectAnalysis(ana: SavedAnalysis) {
    hydrateAnalysisIntoDraft(ana);
    setSubTab('analysis');
  }

  async function handleSaveAnalysisEdits() {
    if (!activeAnalysis || !draftBrief) return;
    setSavingEdits(true);
    try {
      const updated = await workspaceClient.updateAnalysis(accessToken, activeAnalysis.id, {
        editableBrief: draftBrief,
        result: {
          ...activeAnalysis.result,
          requirements: draftReqs,
          brief: draftBrief,
        },
        activityType: 'requirement_edited',
        entityId: activeAnalysis.id,
      });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              analyses: prev.analyses.map((a) => (a.id === updated.id ? updated : a)),
            }
          : prev,
      );
      onNotify('Saved updates to persistent workspace');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed — please retry', 'error');
    } finally {
      setSavingEdits(false);
    }
  }

  function handleUpdateRequirement(
    id: string,
    patch: { label?: string; suggestedClarification?: string },
  ) {
    if (!activeAnalysis) return;
    const now = new Date().toISOString();
    setDraftReqs((prev) => {
      const next = prev.map((r) =>
        r.id === id
          ? {
              ...r,
              ...patch,
              modificationHistory: [
                ...(r.modificationHistory ?? []),
                {
                  timestamp: now,
                  actor: 'User' as const,
                  action: 'edited',
                  previousValue: r.label,
                  newValue: patch.label ?? r.label,
                },
              ],
            }
          : r,
      );
      setDraftBrief(
        buildBriefFromAnalysis(
          activeAnalysis.projectType,
          next,
          activeAnalysis.result.missingDecisions,
        ),
      );
      return next;
    });
  }

  function handleSetApproval(id: string, status: ApprovalStatus) {
    if (!activeAnalysis) return;
    const now = new Date().toISOString();
    setDraftReqs((prev) => {
      const next = prev.map((r) =>
        r.id === id
          ? {
              ...r,
              approvalStatus: status,
              modificationHistory: [
                ...(r.modificationHistory ?? []),
                {
                  timestamp: now,
                  actor: 'User' as const,
                  action: status.toLowerCase(),
                  previousValue: r.approvalStatus ?? 'Pending',
                  newValue: status,
                },
              ],
            }
          : r,
      );
      setDraftBrief(
        buildBriefFromAnalysis(
          activeAnalysis.projectType,
          next,
          activeAnalysis.result.missingDecisions,
        ),
      );
      setDraftDeliverables(
        deriveDeliverablesFromAnalysis(next, activeAnalysis.result.missingDecisions),
      );
      return next;
    });
  }

  async function handleResolveConflict(
    conflictId: string,
    status: ConflictResolutionStatus,
    note: string,
  ) {
    if (!activeAnalysis) return;
    const now = new Date().toISOString();
    const nextConflicts = (activeAnalysis.result.conflicts ?? []).map((c) =>
      c.id === conflictId
        ? {
            ...c,
            resolutionStatus: status,
            decisionNote: note,
            decisionHistory: [
              ...c.decisionHistory,
              { status, note, decidedBy: 'User' as const, decidedAt: now },
            ],
          }
        : c,
    );
    try {
      const updated = await workspaceClient.updateAnalysis(accessToken, activeAnalysis.id, {
        result: { ...activeAnalysis.result, conflicts: nextConflicts },
        activityType: 'conflict_resolved',
        entityId: conflictId,
      });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              analyses: prev.analyses.map((a) => (a.id === updated.id ? updated : a)),
            }
          : prev,
      );
      onNotify('Conflict decision saved');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save conflict decision', 'error');
    }
  }

  async function handleCreateVersion(description: string, approvalStatus: 'draft' | 'approved') {
    if (!activeAnalysis || !draftBrief) return;
    const created = await workspaceClient.createVersion(accessToken, {
      projectId,
      analysisId: activeAnalysis.id,
      parentVersionId: detail?.versions[0]?.id,
      description,
      approvalStatus,
      briefSnapshot: draftBrief,
      requirementSnapshot: draftReqs,
      missingSnapshot: activeAnalysis.result.missingDecisions,
      conflictSnapshot: activeAnalysis.result.conflicts ?? [],
    });
    setDetail((prev) => (prev ? { ...prev, versions: [created, ...prev.versions] } : prev));
    onNotify(`Created immutable brief version v${created.versionNumber}`);
  }

  function handleInspectVersion(version: BriefVersion) {
    setDraftBrief(structuredClone(version.briefSnapshot));
    setDraftReqs(structuredClone(version.requirementSnapshot));
    setDraftDeliverables(
      deriveDeliverablesFromAnalysis(version.requirementSnapshot, version.missingSnapshot),
    );
    setSubTab('brief');
    onNotify(
      `Loaded v${version.versionNumber} into editor (saving edits creates a new revision; v${version.versionNumber} remains immutable)`,
    );
  }

  if (loading) {
    return (
      <div className="paper-sheet rounded-[4px] p-8 text-center text-sm text-[var(--ink-secondary)]">
        Loading persistent project workspace...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="paper-sheet space-y-3 rounded-[4px] border border-[var(--status-danger-border)] p-6">
        <p className="text-sm text-[var(--status-danger-fg)]">
          {error ?? 'Project workspace could not be loaded.'}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onBackToProjects}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to projects</span>
        </Button>
      </div>
    );
  }

  const tabs: ReadonlyArray<{ id: ProjectSubTab; label: string; Icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview & Analyses', Icon: LayoutDashboard },
    { id: 'scope', label: 'Scope Intelligence', Icon: Compass },
    { id: 'specs', label: 'Specification Studio', Icon: FileCode2 },
    { id: 'documents', label: 'Documents', Icon: FileUp },
    { id: 'integrations', label: 'Integrations', Icon: PlugZap },
    { id: 'analysis', label: 'Requirements', Icon: FolderOpen },
    { id: 'brief', label: 'Brief', Icon: FileText },
    { id: 'deliverables', label: 'Deliverables', Icon: CheckSquare },
    { id: 'questions', label: 'Questions', Icon: HelpCircle },
    { id: 'versions', label: `Versions (${detail.versions.length})`, Icon: GitBranch },
    {
      id: 'collaboration',
      label: `Client Portal (${detail.submissions.length})`,
      Icon: MessageSquare,
    },
    { id: 'activity', label: 'Activity', Icon: Activity },
    { id: 'settings', label: 'Settings', Icon: Settings },
  ];

  const trustSummary = activeAnalysis
    ? buildTrustSummary(
        draftReqs,
        activeAnalysis.result.missingDecisions,
        activeAnalysis.result.conflicts ?? [],
        activeAnalysis.result.verification,
      )
    : null;

  return (
    <div className="space-y-6">
      <div className="paper-sheet rounded-[4px] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onBackToProjects}>
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All projects</span>
              </Button>
              <Badge variant={detail.project.status === 'active' ? 'confirmed' : 'outline'}>
                {detail.project.status}
              </Badge>
              <Badge variant="outline">{detail.project.projectType}</Badge>
              {detail.project.clientName ? (
                <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                  Client: {detail.project.clientName}
                </span>
              ) : null}
            </div>
            <h1 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
              {detail.project.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeAnalysis && draftBrief ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleSaveAnalysisEdits()}
                  disabled={savingEdits}
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingEdits ? 'Saving...' : 'Save edits'}</span>
                </Button>
                <ExportMenu
                  brief={draftBrief}
                  deliverables={draftDeliverables}
                  questions={activeAnalysis.result.questions}
                  onNotify={onNotify}
                />
              </>
            ) : null}
          </div>
        </div>

        <nav aria-label="Project sections" className="mt-3 flex flex-wrap gap-1">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium transition-colors',
                subTab === id
                  ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>

      {subTab === 'overview' ? (
        <section
          aria-label="Project overview and saved analyses"
          className="paper-sheet space-y-5 rounded-[4px] p-6"
        >
          <div className="border-b border-[var(--border-hairline)] pb-4">
            <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
              Saved analyses ({detail.analyses.length})
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Original client requests stay preserved verbatim even as you edit briefs or review
              submissions.
            </p>
          </div>

          {detail.analyses.length === 0 ? (
            <div className="rounded-[2px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--ink-secondary)]">
              No analyses saved to this project yet. Switch to the Analyzer in top navigation and
              click &ldquo;Save to project&rdquo; to persist an analysis here.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
              {detail.analyses.map((ana) => (
                <li
                  key={ana.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--ink-primary)]">{ana.title}</span>
                      <Badge variant="outline">{ana.reviewLevel}</Badge>
                      <Badge variant="outline">{ana.result.requirements.length} reqs</Badge>
                    </div>
                    <p className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                      Updated {new Date(ana.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button type="button" size="sm" onClick={() => handleSelectAnalysis(ana)}>
                      Reopen
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void workspaceClient
                          .duplicateAnalysis(accessToken, ana.id)
                          .then((copy) => {
                            setDetail((prev) =>
                              prev ? { ...prev, analyses: [copy, ...prev.analyses] } : prev,
                            );
                            onNotify('Analysis duplicated');
                          })
                          .catch((err) =>
                            onNotify(err instanceof Error ? err.message : 'Copy failed', 'error'),
                          );
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void workspaceClient
                          .deleteAnalysis(accessToken, ana.id)
                          .then(() => {
                            setDetail((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    analyses: prev.analyses.filter((x) => x.id !== ana.id),
                                  }
                                : prev,
                            );
                            onNotify('Analysis deleted');
                          })
                          .catch((err) =>
                            onNotify(err instanceof Error ? err.message : 'Delete failed', 'error'),
                          );
                      }}
                    >
                      <Trash2
                        className="h-3.5 w-3.5 text-[var(--status-danger-fg)]"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {subTab === 'scope' ? (
        <Suspense
          fallback={
            <div className="paper-sheet rounded-[4px] p-6 text-xs">
              Loading Scope Intelligence...
            </div>
          }
        >
          <ScopeIntelligenceDashboard
            projectId={projectId}
            accessToken={accessToken}
            workspaceClient={workspaceClient}
            versions={detail.versions}
            submissions={detail.submissions}
            activityEvents={detail.activityEvents}
            onWorkspaceRefresh={loadWorkspace}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {subTab === 'specs' ? (
        <Suspense
          fallback={
            <div className="paper-sheet rounded-[4px] p-6 text-xs">
              Loading Specification Studio...
            </div>
          }
        >
          <SpecificationStudioPanel
            project={detail.project}
            accessToken={accessToken}
            workspaceClient={workspaceClient}
            versions={detail.versions}
            activeAnalysis={activeAnalysis}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {subTab === 'documents' ? (
        <Suspense
          fallback={
            <div className="paper-sheet rounded-[4px] p-6 text-xs">
              Loading Document Intelligence...
            </div>
          }
        >
          <DocumentIntelligencePanel
            mode="persistent"
            projectId={projectId}
            projectType={detail.project.projectType}
            accessToken={accessToken}
            workspaceClient={workspaceClient}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {subTab === 'integrations' ? (
        <Suspense
          fallback={
            <div className="paper-sheet rounded-[4px] p-6 text-xs">Loading Integrations...</div>
          }
        >
          <IntegrationsPanel
            projectId={projectId}
            accessToken={accessToken}
            workspaceClient={workspaceClient}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {subTab === 'analysis' && activeAnalysis ? (
        <AnalysisWorkspace
          originalText={activeAnalysis.originalText}
          requirements={draftReqs}
          missingDecisions={activeAnalysis.result.missingDecisions}
          conflicts={activeAnalysis.result.conflicts ?? []}
          trustSummary={trustSummary}
          reviewLevel={activeAnalysis.reviewLevel}
          warnings={activeAnalysis.result.warnings}
          activeRequirementId={activeReqId}
          onSelectRequirement={setActiveReqId}
          onUpdateRequirement={handleUpdateRequirement}
          onSetRequirementApproval={handleSetApproval}
          onResolveConflict={(id, status, note) => void handleResolveConflict(id, status, note)}
        />
      ) : null}

      {subTab === 'brief' && activeAnalysis && draftBrief ? (
        <BriefEditor
          brief={draftBrief}
          onChangeBrief={(updater) => setDraftBrief((prev) => (prev ? updater(prev) : prev))}
          onResetDraft={() => {
            setDraftBrief(
              buildBriefFromAnalysis(
                activeAnalysis.projectType,
                draftReqs,
                activeAnalysis.result.missingDecisions,
              ),
            );
            onNotify('Brief reset to verified requirements draft');
          }}
        />
      ) : null}

      {subTab === 'deliverables' ? (
        <DeliverablesChecklist
          items={draftDeliverables}
          onToggle={(id) =>
            setDraftDeliverables((prev) =>
              prev.map((i) => (i.id === id ? { ...i, completed: !i.completed } : i)),
            )
          }
          onUpdateTitle={(id, title) =>
            setDraftDeliverables((prev) => prev.map((i) => (i.id === id ? { ...i, title } : i)))
          }
          onAdd={(title) =>
            setDraftDeliverables((prev) => [
              ...prev,
              { id: `deliv-custom-${Date.now()}`, title, completed: false, source: 'custom' },
            ])
          }
          onRemove={(id) => setDraftDeliverables((prev) => prev.filter((i) => i.id !== id))}
        />
      ) : null}

      {subTab === 'questions' && activeAnalysis ? (
        <ClientQuestions
          questions={activeAnalysis.result.questions}
          relatedLabels={
            new Map([
              ...draftReqs.map((r) => [r.id, r.label] as const),
              ...activeAnalysis.result.missingDecisions.map((m) => [m.id, m.label] as const),
            ])
          }
          onUpdateQuestion={() => onNotify('Edit question in Analyzer or Client Portal follow-up')}
          onNotify={onNotify}
        />
      ) : null}

      {subTab === 'versions' ? (
        <VersionHistoryPanel
          versions={detail.versions}
          canCreateRevision={Boolean(activeAnalysis && draftBrief)}
          onCreateVersion={handleCreateVersion}
          onLoadSnapshotToWorkspace={handleInspectVersion}
        />
      ) : null}

      {subTab === 'collaboration' ? (
        <div className="space-y-6">
          <ShareLinksPanel
            links={detail.shareLinks}
            onCreateLink={async (input: {
              label: string;
              expiresInDays: number;
              permissions: SharePermissions;
            }) => {
              const created = await workspaceClient.createShareLink(accessToken, {
                projectId,
                analysisId: activeAnalysis?.id,
                ...input,
              });
              setDetail((prev) =>
                prev ? { ...prev, shareLinks: [created.link, ...prev.shareLinks] } : prev,
              );
              return created;
            }}
            onRevokeLink={async (linkId) => {
              const revoked = await workspaceClient.revokeShareLink(accessToken, linkId);
              setDetail((prev) =>
                prev
                  ? {
                      ...prev,
                      shareLinks: prev.shareLinks.map((l) => (l.id === linkId ? revoked : l)),
                    }
                  : prev,
              );
              onNotify('Share link revoked');
            }}
            onNotify={onNotify}
          />

          <ClientSubmissionsPanel
            submissions={detail.submissions}
            onReviewSubmission={async (input) => {
              const outcome = await workspaceClient.reviewSubmission(accessToken, input);
              await loadWorkspace();
              onNotify(
                outcome.newVersion
                  ? `Applied decisions and created immutable brief v${outcome.newVersion.versionNumber}`
                  : 'Client submission review saved',
              );
            }}
          />
        </div>
      ) : null}

      {subTab === 'activity' ? (
        <ActivityTimelinePanel
          events={detail.activityEvents}
          title={`${detail.project.name} activity`}
        />
      ) : null}

      {subTab === 'settings' ? (
        <ProjectSettingsPanel
          project={detail.project}
          onUpdateProject={async (patch: {
            name?: string;
            description?: string;
            projectType?: ProjectType;
            clientName?: string | null;
            status?: ProjectStatus;
          }) => {
            const updated = await workspaceClient.updateProject(accessToken, projectId, patch);
            setDetail((prev) => (prev ? { ...prev, project: updated } : prev));
            onNotify('Project settings saved');
          }}
          onDuplicateProject={async () => {
            await workspaceClient.duplicateProject(accessToken, projectId);
            onNotify('Project duplicated');
            onBackToProjects();
          }}
          onDeleteProject={async () => {
            await workspaceClient.deleteProject(accessToken, projectId);
            onNotify('Project deleted');
            onProjectDeleted();
          }}
        />
      ) : null}
    </div>
  );
}
