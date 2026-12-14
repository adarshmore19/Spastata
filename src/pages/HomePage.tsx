import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  ClipboardList,
  FileText,
  FileUp,
  FolderPlus,
  HelpCircle,
  Info,
  MessageSquarePlus,
  Save,
} from 'lucide-react';
import { AnalysisWorkspace } from '@/components/analysis/AnalysisWorkspace';
import { AuthModal } from '@/components/auth/AuthModal';
import { BriefEditor } from '@/components/brief/BriefEditor';
import { ClientReplyMerge } from '@/components/brief/ClientReplyMerge';
import { DeliverablesChecklist } from '@/components/brief/DeliverablesChecklist';
import { ExportMenu } from '@/components/brief/ExportMenu';
import { DemoShowcaseSection } from '@/components/demo/DemoShowcaseSection';
import { RequestInput } from '@/components/input/RequestInput';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState } from '@/components/layout/EmptyState';
import type { AppNavSection } from '@/components/layout/Header';
import { LoadingState } from '@/components/layout/LoadingState';
import { OnboardingBanner } from '@/components/layout/OnboardingBanner';
import { ClientQuestions } from '@/components/questions/ClientQuestions';
import type { ProjectSubTab } from '@/components/workspace/ProjectWorkspaceShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToastRegion } from '@/components/ui/toast';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useSpastataWorkspace, type WorkspaceView } from '@/hooks/useSpastataWorkspace';
import { useToast } from '@/hooks/useToast';
import type {
  ActivityEvent,
  DemoPersona,
  GlobalSearchResult,
  Project,
  ProjectStatus,
  ProjectType,
  UserProfile,
  WorkspaceNotification,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import type { AnalysisService } from '@/services/analysisService';
import { apiWorkspaceClient, type WorkspaceClient } from '@/services/workspaceClient';

const AccountSettingsPanel = lazy(() =>
  import('@/components/auth/AccountSettingsPanel').then((m) => ({
    default: m.AccountSettingsPanel,
  })),
);
const ClientPortalPage = lazy(() =>
  import('@/components/portal/ClientPortalPage').then((m) => ({
    default: m.ClientPortalPage,
  })),
);
const ActivityTimelinePanel = lazy(() =>
  import('@/components/workspace/ActivityTimelinePanel').then((m) => ({
    default: m.ActivityTimelinePanel,
  })),
);
const ProjectsDashboard = lazy(() =>
  import('@/components/workspace/ProjectsDashboard').then((m) => ({
    default: m.ProjectsDashboard,
  })),
);
const ProjectWorkspaceShell = lazy(() =>
  import('@/components/workspace/ProjectWorkspaceShell').then((m) => ({
    default: m.ProjectWorkspaceShell,
  })),
);
const DocumentIntelligencePanel = lazy(() =>
  import('@/components/workspace/documents/DocumentIntelligencePanel').then((m) => ({
    default: m.DocumentIntelligencePanel,
  })),
);

const WORKSPACE_TABS: ReadonlyArray<{
  id: WorkspaceView;
  index: string;
  label: string;
  Icon: typeof ClipboardList;
}> = [
  { id: 'analysis', index: '01', label: 'Analysis & Quotes', Icon: ClipboardList },
  { id: 'brief', index: '02', label: 'Project Brief', Icon: FileText },
  { id: 'deliverables', index: '03', label: 'Deliverables', Icon: CheckSquare },
  { id: 'questions', index: '04', label: 'Client Questions', Icon: HelpCircle },
  { id: 'reply', index: '05', label: 'Client Reply', Icon: MessageSquarePlus },
];

interface HomePageProps {
  analysisService?: AnalysisService;
  workspaceClient?: WorkspaceClient;
  initialAuthSession?: { accessToken: string; profile: UserProfile } | null;
}

export function HomePage({
  analysisService,
  workspaceClient = apiWorkspaceClient,
  initialAuthSession,
}: HomePageProps) {
  const { toasts, notify, dismiss } = useToast();
  const ws = useSpastataWorkspace(analysisService);
  const auth = useAuthSession(workspaceClient, { initialSession: initialAuthSession });

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasAnalysis = Boolean(ws.analysisResult && ws.brief);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<AppNavSection>('overview');
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [openProjectId, setOpenProjectId] = useState<string | null>(null);
  const [openProjectSubTab, setOpenProjectSubTab] = useState<ProjectSubTab>('overview');
  const [recentEvents, setRecentEvents] = useState<ActivityEvent[]>([]);
  const [notifications, setNotifications] = useState<WorkspaceNotification[]>([]);
  const [showEphemeralDocs, setShowEphemeralDocs] = useState(false);
  const [launchingDemoPersona, setLaunchingDemoPersona] = useState<DemoPersona | null>(null);
  const [portalResetKey, setPortalResetKey] = useState(0);

  const [saveTargetProjectId, setSaveTargetProjectId] = useState<string>('');
  const [saveAnalysisTitle, setSaveAnalysisTitle] = useState<string>('');
  const [savingToProject, setSavingToProject] = useState(false);

  const handleNotify = useCallback(
    (title: string, tone: 'default' | 'error' = 'default') => {
      notify({ title, tone });
    },
    [notify],
  );

  const refreshProjects = useCallback(async () => {
    if (!auth.accessToken) return;
    setProjectsLoading(true);
    try {
      const list = await workspaceClient.listProjects(auth.accessToken);
      setProjects(list);
      if (list[0] && !saveTargetProjectId) {
        setSaveTargetProjectId(list[0].id);
      }
    } catch (err) {
      handleNotify(err instanceof Error ? err.message : 'Unable to fetch projects', 'error');
    } finally {
      setProjectsLoading(false);
    }
  }, [auth.accessToken, handleNotify, saveTargetProjectId, workspaceClient]);

  const refreshNotifications = useCallback(async () => {
    if (!auth.accessToken) return;
    try {
      const items = await workspaceClient.listNotifications(auth.accessToken);
      setNotifications(items);
    } catch {
      // Non-blocking notification fetch
    }
  }, [auth.accessToken, workspaceClient]);

  useEffect(() => {
    if (!auth.accessToken) {
      // Wipe authenticated client state immediately upon logout or session expiration
      setProjects([]);
      setOpenProjectId(null);
      setRecentEvents([]);
      setNotifications([]);
      setActiveNav('overview');
      return;
    }
    void refreshProjects();
    void refreshNotifications();
  }, [auth.accessToken, refreshNotifications, refreshProjects]);

  useEffect(() => {
    if (!auth.accessToken || activeNav !== 'recent_activity') return;
    void workspaceClient
      .listActivity(auth.accessToken)
      .then(setRecentEvents)
      .catch((err) =>
        handleNotify(err instanceof Error ? err.message : 'Unable to load activity', 'error'),
      );
  }, [activeNav, auth.accessToken, handleNotify, workspaceClient]);

  async function handleSaveCurrentAnalysis() {
    if (!auth.accessToken || !ws.analysisResult || !ws.brief) return;
    setSavingToProject(true);
    try {
      let targetProjectId = saveTargetProjectId;
      if (!targetProjectId) {
        const created = await workspaceClient.createProject(auth.accessToken, {
          name: `${ws.projectType.toUpperCase()} Brief (${new Date().toLocaleDateString()})`,
          description: 'Imported from Spastata Analyzer',
          projectType: ws.projectType,
          status: 'active',
        });
        targetProjectId = created.id;
        setProjects((prev) => [created, ...prev]);
        setSaveTargetProjectId(created.id);
      }

      const persisted = await workspaceClient.saveAnalysis(auth.accessToken, targetProjectId, {
        title: saveAnalysisTitle.trim() || `Analysis (${ws.projectType})`,
        result: {
          ...ws.analysisResult,
          requirements: ws.requirements,
          missingDecisions: ws.missingDecisions,
          conflicts: ws.conflicts,
          brief: ws.brief,
        },
        editableBrief: ws.brief,
      });

      setSaveAnalysisTitle('');
      handleNotify(`Saved "${persisted.title}" to persistent workspace`);
      setOpenProjectId(targetProjectId);
      setActiveNav('projects');
    } catch (err) {
      handleNotify(err instanceof Error ? err.message : 'Save failed — retry', 'error');
    } finally {
      setSavingToProject(false);
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const dir = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (index + dir + WORKSPACE_TABS.length) % WORKSPACE_TABS.length;
    const nextTab = WORKSPACE_TABS[nextIdx];
    if (nextTab) {
      ws.setActiveView(nextTab.id);
      tabRefs.current[nextIdx]?.focus();
    }
  }

  const errorBanner = ws.error ? (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger-fg)]"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{ws.error}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => void ws.runAnalysis()}>
          Retry
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => void ws.runOfflineRules()}>
          Run rules-only offline
        </Button>
      </div>
    </div>
  ) : null;

  function handleSearchResultJump(result: GlobalSearchResult) {
    const subTabMap: Record<GlobalSearchResult['kind'], ProjectSubTab> = {
      project: 'overview',
      requirement: 'analysis',
      brief: 'brief',
      scope_proposal: 'scope',
      specification: 'specs',
      document: 'documents',
      activity: 'activity',
    };
    setOpenProjectId(result.projectId);
    setOpenProjectSubTab(subTabMap[result.kind]);
    setActiveNav('projects');
  }

  async function handleLaunchDemo(persona: DemoPersona) {
    setLaunchingDemoPersona(persona);
    try {
      const outcome = await auth.startDemo(persona);
      if (!outcome.ok) {
        handleNotify('Unable to start demo environment right now', 'error');
        return;
      }
      setOpenProjectId(null);
      if (persona === 'client') {
        setActiveNav('overview');
        setPortalResetKey((prev) => prev + 1);
        handleNotify('Loaded Taylor Smith Client Review Portal (Demo)');
      } else {
        setActiveNav('projects');
        handleNotify(
          persona === 'agency'
            ? 'Loaded Jordan Lee Agency Demo Workspace'
            : 'Loaded Alex Morgan Freelancer Demo Workspace',
        );
      }
    } finally {
      setLaunchingDemoPersona(null);
    }
  }

  async function handleResetDemo() {
    const ok = await auth.resetDemo();
    if (!ok) {
      handleNotify('Unable to reset demo environment', 'error');
      return;
    }
    setOpenProjectId(null);
    setPortalResetKey((prev) => prev + 1);
    await refreshProjects();
    handleNotify('Demo environment restored to initial seeded data');
  }

  function handleScrollToDemoSection() {
    setActiveNav('overview');
    if (typeof document !== 'undefined') {
      document.getElementById('demo-section')?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <AppShell
      hasResult={hasAnalysis}
      activeView={ws.activeView}
      profile={auth.profile}
      activeNav={activeNav}
      notifications={notifications}
      onRefreshNotifications={refreshNotifications}
      onMarkNotificationRead={async (id) => {
        if (!auth.accessToken) return;
        await workspaceClient.markNotificationRead(auth.accessToken, id);
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      }}
      onGlobalSearch={
        auth.accessToken ? (q) => workspaceClient.globalSearch(auth.accessToken!, q) : undefined
      }
      onSelectSearchResult={handleSearchResultJump}
      onSelectNav={(section) => {
        setActiveNav(section);
        if (section !== 'projects') {
          setOpenProjectId(null);
        }
      }}
      onOpenAuth={() => setAuthModalOpen(true)}
      onTryDemo={handleScrollToDemoSection}
      onResetDemo={() => void handleResetDemo()}
      onExitDemo={() => {
        auth.exitDemo();
        setOpenProjectId(null);
        setActiveNav('overview');
        handleNotify('Exited demo environment');
      }}
      demoBusy={auth.demoBusy}
    >
      {auth.profile?.isDemo &&
      auth.profile.demoPersona === 'client' &&
      auth.demoPortalToken &&
      activeNav !== 'settings' ? (
        <Suspense fallback={<LoadingState />}>
          <div className="space-y-4">
            <ClientPortalPage
              key={`demo-portal-${portalResetKey}`}
              token={auth.demoPortalToken}
              workspaceClient={workspaceClient}
            />
          </div>
        </Suspense>
      ) : auth.profile && activeNav === 'projects' ? (
        openProjectId && auth.accessToken ? (
          <Suspense
            fallback={
              <div className="paper-sheet rounded-[4px] p-8 text-center text-sm">
                Loading project workspace...
              </div>
            }
          >
            <ProjectWorkspaceShell
              projectId={openProjectId}
              accessToken={auth.accessToken}
              workspaceClient={workspaceClient}
              initialSubTab={openProjectSubTab}
              onBackToProjects={() => {
                setOpenProjectId(null);
                setOpenProjectSubTab('overview');
                void refreshProjects();
              }}
              onProjectDeleted={() => {
                setOpenProjectId(null);
                setOpenProjectSubTab('overview');
                void refreshProjects();
              }}
              onNotify={handleNotify}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<LoadingState />}>
            <ProjectsDashboard
              projects={projects}
              loading={projectsLoading}
              onCreateProject={async (input: {
                name: string;
                description: string;
                projectType: ProjectType;
                clientName?: string;
                status: ProjectStatus;
              }) => {
                if (!auth.accessToken) return;
                const created = await workspaceClient.createProject(auth.accessToken, input);
                setProjects((prev) => [created, ...prev]);
                setOpenProjectId(created.id);
                setOpenProjectSubTab('overview');
                handleNotify(`Created project "${created.name}"`);
              }}
              onOpenProject={(id) => {
                setOpenProjectId(id);
                setOpenProjectSubTab('overview');
              }}
              onDuplicateProject={async (id) => {
                if (!auth.accessToken) return;
                const copy = await workspaceClient.duplicateProject(auth.accessToken, id);
                setProjects((prev) => [copy, ...prev]);
                handleNotify(`Duplicated project "${copy.name}"`);
              }}
              onArchiveProject={async (id) => {
                if (!auth.accessToken) return;
                const archived = await workspaceClient.updateProject(auth.accessToken, id, {
                  status: 'archived',
                });
                setProjects((prev) => prev.map((p) => (p.id === id ? archived : p)));
                handleNotify('Project archived');
              }}
              onDeleteProject={async (id) => {
                if (!auth.accessToken) return;
                await workspaceClient.deleteProject(auth.accessToken, id);
                setProjects((prev) => prev.filter((p) => p.id !== id));
                handleNotify('Project deleted');
              }}
            />
          </Suspense>
        )
      ) : auth.profile && activeNav === 'recent_activity' ? (
        <Suspense fallback={<LoadingState />}>
          <ActivityTimelinePanel events={recentEvents} title="Recent activity across workspaces" />
        </Suspense>
      ) : auth.profile && activeNav === 'shared' ? (
        <section aria-label="Shared projects" className="paper-sheet rounded-[4px] p-6">
          <div className="border-b border-[var(--border-hairline)] pb-4">
            <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
              Collaborations
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-medium text-[var(--ink-primary)]">
              Shared with me
            </h1>
          </div>
          {projects.filter((p) => p.ownerId !== auth.profile?.id).length === 0 ? (
            <p className="mt-5 text-sm text-[var(--ink-secondary)]">
              No projects owned by other team members are shared with your account yet. Clients
              without Spastata accounts collaborate directly via token share links inside a project.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--border-hairline)]">
              {projects
                .filter((p) => p.ownerId !== auth.profile?.id)
                .map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-3">
                    <span className="font-medium">{p.name}</span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setOpenProjectId(p.id);
                        setActiveNav('projects');
                      }}
                    >
                      Open
                    </Button>
                  </li>
                ))}
            </ul>
          )}
        </section>
      ) : auth.profile && activeNav === 'settings' ? (
        <Suspense fallback={<LoadingState />}>
          <AccountSettingsPanel auth={auth} onNotify={handleNotify} />
        </Suspense>
      ) : !hasAnalysis && !ws.isLoading ? (
        <div className="space-y-6">
          <OnboardingBanner />

          <div className="no-print flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowEphemeralDocs((prev) => !prev)}
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {showEphemeralDocs
                  ? 'Hide ephemeral document ingestion'
                  : 'Upload PDF / DOCX / Email (Ephemeral)'}
              </span>
            </Button>
          </div>

          {showEphemeralDocs ? (
            <Suspense fallback={<LoadingState />}>
              <DocumentIntelligencePanel
                mode="ephemeral"
                projectType={ws.projectType}
                workspaceClient={workspaceClient}
                onAdoptExtractedRequest={(text) => {
                  ws.handleTextChange(text);
                }}
                onNotify={handleNotify}
              />
            </Suspense>
          ) : null}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-7">
              <RequestInput
                text={ws.requestText}
                projectType={ws.projectType}
                isLoading={ws.isLoading}
                isCompact={false}
                validationError={ws.validationError}
                onTextChange={ws.handleTextChange}
                onProjectTypeChange={ws.setProjectType}
                onAnalyze={() => void ws.runAnalysis()}
                onRunDemo={() => void ws.runDeterministicDemo()}
                onClear={ws.clearWorkspace}
                onLoadScenario={ws.loadScenario}
              />
            </div>
            <div className="lg:col-span-5">
              <EmptyState />
            </div>
          </div>

          {errorBanner}

          {!auth.profile ? (
            <DemoShowcaseSection
              onLaunchDemo={(persona) => void handleLaunchDemo(persona)}
              launchingPersona={launchingDemoPersona}
            />
          ) : null}
        </div>
      ) : (
        <div className="space-y-6">
          <RequestInput
            text={ws.requestText}
            projectType={ws.projectType}
            isLoading={ws.isLoading}
            isCompact={true}
            validationError={ws.validationError}
            onTextChange={ws.handleTextChange}
            onProjectTypeChange={ws.setProjectType}
            onAnalyze={() => void ws.runAnalysis()}
            onRunDemo={() => void ws.runDeterministicDemo()}
            onClear={ws.clearWorkspace}
            onLoadScenario={ws.loadScenario}
          />

          {errorBanner}

          {ws.isLoading ? (
            <LoadingState />
          ) : ws.analysisResult && ws.brief ? (
            <div className="space-y-6">
              {ws.isDemoMode ? (
                <div
                  role="status"
                  className="no-print flex items-center gap-2 rounded-[2px] border border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] px-4 py-2.5 text-xs text-[var(--status-unclear-fg)]"
                >
                  <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Demo mode (offline deterministic rules):</strong> Running local Phase 2
                    rules engine without live AI API calls.
                  </span>
                </div>
              ) : null}

              <div className="no-print paper-sheet flex flex-wrap items-center justify-between gap-3 rounded-[4px] px-4 py-3 text-xs">
                {auth.profile ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <FolderPlus
                        className="h-4 w-4 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[var(--ink-primary)]">
                        Save analysis to workspace:
                      </span>
                      <select
                        aria-label="Target project for saving analysis"
                        value={saveTargetProjectId}
                        onChange={(e) => setSaveTargetProjectId(e.target.value)}
                        className="h-8 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                      >
                        <option value="">+ Create new project automatically</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        aria-label="Analysis title to save"
                        placeholder="Title (optional)..."
                        value={saveAnalysisTitle}
                        onChange={(e) => setSaveAnalysisTitle(e.target.value)}
                        className="h-8 w-44 text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingToProject}
                      onClick={() => void handleSaveCurrentAnalysis()}
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{savingToProject ? 'Saving...' : 'Save to project'}</span>
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="text-[var(--ink-secondary)]">
                      Anonymous Mode A: this analysis stays only in browser memory. Want version
                      history or client share links?
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAuthModalOpen(true)}
                    >
                      Sign in to save to a project
                    </Button>
                  </>
                )}
              </div>

              <div className="no-print paper-sheet flex flex-col justify-between gap-3 rounded-[4px] px-4 pt-2 sm:flex-row sm:items-center sm:px-6">
                <div
                  role="tablist"
                  aria-label="Spastata workspace views"
                  className="flex flex-wrap items-center gap-1 sm:gap-5"
                >
                  {WORKSPACE_TABS.map(({ id, index, label, Icon }, tabIndex) => {
                    const selected = ws.activeView === id;
                    return (
                      <button
                        key={id}
                        ref={(el) => {
                          tabRefs.current[tabIndex] = el;
                        }}
                        id={`workspace-tab-${id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={`workspace-panel-${id}`}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => ws.setActiveView(id)}
                        onKeyDown={(e) => handleTabKeyDown(e, tabIndex)}
                        className={cn(
                          'relative inline-flex cursor-pointer items-center gap-2 border-b-2 px-2 py-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none',
                          selected
                            ? 'border-[var(--accent-primary)] text-[var(--ink-primary)]'
                            : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
                        )}
                      >
                        <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                          {index}
                        </span>
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="pb-2 sm:pb-0">
                  <ExportMenu
                    brief={ws.brief}
                    deliverables={ws.deliverables}
                    questions={ws.questions}
                    versions={ws.sessionVersions}
                    unclearRequirements={ws.requirements.filter(
                      (r) => r.classification === 'Unclear',
                    )}
                    conflicts={ws.conflicts}
                    onNotify={handleNotify}
                  />
                </div>
              </div>

              <div
                key={ws.activeView}
                id={`workspace-panel-${ws.activeView}`}
                role="tabpanel"
                aria-labelledby={`workspace-tab-${ws.activeView}`}
                className="animate-enter"
              >
                {ws.activeView === 'analysis' ? (
                  <AnalysisWorkspace
                    originalText={ws.analyzedSourceText}
                    requirements={ws.requirements}
                    missingDecisions={ws.missingDecisions}
                    conflicts={ws.conflicts}
                    trustSummary={ws.trustSummary}
                    reviewLevel={ws.analysisResult.reviewLevel}
                    warnings={ws.analysisResult.warnings}
                    activeRequirementId={ws.activeRequirementId}
                    onSelectRequirement={ws.setActiveRequirementId}
                    onUpdateRequirement={ws.updateRequirement}
                    onSetRequirementApproval={(id, status) => {
                      ws.setRequirementApproval(id, status);
                      handleNotify(`Requirement marked ${status.toLowerCase()}`);
                    }}
                    onResolveConflict={(id, status, note) => {
                      ws.resolveConflict(id, status, note);
                      handleNotify('Conflict decision saved');
                    }}
                  />
                ) : null}

                {ws.activeView === 'brief' ? (
                  <BriefEditor
                    brief={ws.brief}
                    onChangeBrief={(updater) =>
                      ws.setBrief((prev) => (prev ? updater(prev) : prev))
                    }
                    onResetDraft={() => {
                      ws.resetBriefDraft();
                      handleNotify('Brief reset to generated draft');
                    }}
                  />
                ) : null}

                {ws.activeView === 'deliverables' ? (
                  <DeliverablesChecklist
                    items={ws.deliverables}
                    onToggle={ws.toggleDeliverable}
                    onUpdateTitle={ws.updateDeliverableTitle}
                    onAdd={ws.addDeliverable}
                    onRemove={ws.removeDeliverable}
                  />
                ) : null}

                {ws.activeView === 'questions' ? (
                  <ClientQuestions
                    questions={ws.questions}
                    projectType={ws.analysisResult.projectType}
                    relatedLabels={ws.relatedItemLabels}
                    onUpdateQuestion={ws.updateQuestion}
                    onNotify={handleNotify}
                  />
                ) : null}

                {ws.activeView === 'reply' ? (
                  <ClientReplyMerge
                    replyText={ws.replyText}
                    proposals={ws.replyProposals}
                    activeReplyRound={ws.activeReplyRound}
                    sessionVersions={ws.sessionVersions}
                    onReplyTextChange={ws.setReplyText}
                    onAnalyzeReply={() => ws.analyzeReply()}
                    onApprove={(id) => {
                      ws.approveReplyProposal(id);
                      handleNotify('Client reply update approved and versioned in session');
                    }}
                    onApproveAll={() => {
                      ws.approveAllReplyProposals();
                      handleNotify('All pending reply updates approved into next brief version');
                    }}
                    onReject={(id) => {
                      ws.rejectReplyProposal(id);
                      handleNotify('Client reply proposal rejected');
                    }}
                    onClearSessionHistory={() => {
                      ws.clearSessionHistory();
                      handleNotify('Cleared browser-session brief version history');
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <AuthModal open={authModalOpen} auth={auth} onClose={() => setAuthModalOpen(false)} />
      <ToastRegion toasts={toasts} onDismiss={dismiss} />
    </AppShell>
  );
}
