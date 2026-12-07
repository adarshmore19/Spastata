import { useRef } from 'react';
import {
  AlertCircle,
  CheckSquare,
  ClipboardList,
  FileText,
  HelpCircle,
  Info,
  MessageSquarePlus,
} from 'lucide-react';
import { AnalysisWorkspace } from '@/components/analysis/AnalysisWorkspace';
import { BriefEditor } from '@/components/brief/BriefEditor';
import { ClientReplyMerge } from '@/components/brief/ClientReplyMerge';
import { DeliverablesChecklist } from '@/components/brief/DeliverablesChecklist';
import { ExportMenu } from '@/components/brief/ExportMenu';
import { RequestInput } from '@/components/input/RequestInput';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState } from '@/components/layout/EmptyState';
import { LoadingState } from '@/components/layout/LoadingState';
import { ClientQuestions } from '@/components/questions/ClientQuestions';
import { Button } from '@/components/ui/button';
import { ToastRegion } from '@/components/ui/toast';
import { useSpastataWorkspace, type WorkspaceView } from '@/hooks/useSpastataWorkspace';
import { useToast } from '@/hooks/useToast';
import { cn } from '@/lib/utils';
import type { AnalysisService } from '@/services/analysisService';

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
}

export function HomePage({ analysisService }: HomePageProps) {
  const { toasts, notify, dismiss } = useToast();
  const ws = useSpastataWorkspace(analysisService);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasAnalysis = Boolean(ws.analysisResult && ws.brief);

  const handleNotify = (title: string, tone: 'default' | 'error' = 'default') => {
    notify({ title, tone });
  };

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

  return (
    <AppShell hasResult={hasAnalysis} activeView={ws.activeView}>
      {!hasAnalysis && !ws.isLoading ? (
        <div className="space-y-6">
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
                    warnings={ws.analysisResult.warnings}
                    activeRequirementId={ws.activeRequirementId}
                    onSelectRequirement={ws.setActiveRequirementId}
                    onUpdateRequirement={ws.updateRequirement}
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
                    relatedLabels={ws.relatedItemLabels}
                    onUpdateQuestion={ws.updateQuestion}
                    onNotify={handleNotify}
                  />
                ) : null}

                {ws.activeView === 'reply' ? (
                  <ClientReplyMerge
                    replyText={ws.replyText}
                    proposals={ws.replyProposals}
                    onReplyTextChange={ws.setReplyText}
                    onAnalyzeReply={() => ws.analyzeReply()}
                    onApprove={(id) => {
                      ws.approveReplyProposal(id);
                      handleNotify('Client reply update approved and applied');
                    }}
                    onReject={(id) => {
                      ws.rejectReplyProposal(id);
                      handleNotify('Client reply proposal rejected');
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <ToastRegion toasts={toasts} onDismiss={dismiss} />
    </AppShell>
  );
}
