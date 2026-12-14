import { useCallback, useEffect, useState } from 'react';
import { Activity, Compass, FileBarChart2, GitBranch, Layers, ListChecks } from 'lucide-react';
import type { ScopeStateBundle } from '../../../../api/_scopeStore';
import { Button } from '@/components/ui/button';
import type { ActivityEvent, BriefVersion, ScopeChangeSourceType } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { WorkspaceClient } from '@/services/workspaceClient';
import { ScopeBaselinePanel } from './ScopeBaselinePanel';
import { ScopeChangeReviewPanel } from './ScopeChangeReviewPanel';
import { ScopeDependencyGraph } from './ScopeDependencyGraph';
import { ScopeDriftImpactPanel } from './ScopeDriftImpactPanel';
import { ScopeReportPanel } from './ScopeReportPanel';

type ScopeSubView = 'baseline' | 'review' | 'drift' | 'dependencies' | 'report';

interface ScopeIntelligenceDashboardProps {
  projectId: string;
  accessToken: string;
  workspaceClient: WorkspaceClient;
  versions: readonly BriefVersion[];
  submissions: Parameters<typeof ScopeChangeReviewPanel>[0]['submissions'];
  activityEvents: readonly ActivityEvent[];
  onWorkspaceRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'default' | 'error') => void;
}

export function ScopeIntelligenceDashboard({
  projectId,
  accessToken,
  workspaceClient,
  versions,
  submissions,
  activityEvents,
  onWorkspaceRefresh,
  onNotify,
}: ScopeIntelligenceDashboardProps) {
  const [scopeState, setScopeState] = useState<ScopeStateBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ScopeSubView>('baseline');

  const loadScope = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bundle = await workspaceClient.getScopeState(accessToken, projectId);
      setScopeState(bundle);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Scope Intelligence data.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, projectId, workspaceClient]);

  useEffect(() => {
    void loadScope();
  }, [loadScope]);

  if (loading && !scopeState) {
    return (
      <div className="paper-sheet rounded-[4px] p-8 text-center text-sm text-[var(--ink-secondary)]">
        Loading Scope Intelligence baseline & drift models...
      </div>
    );
  }

  if (error || !scopeState) {
    return (
      <div className="paper-sheet space-y-3 rounded-[4px] border border-[var(--status-danger-border)] p-6">
        <p className="text-sm text-[var(--status-danger-fg)]">
          {error ?? 'Scope Intelligence could not be loaded.'}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void loadScope()}>
          Retry
        </Button>
      </div>
    );
  }

  const pendingProposalsCount = scopeState.proposals.filter(
    (p) => p.classification !== 'unchanged' && p.reviewStatus === 'pending',
  ).length;

  const views: ReadonlyArray<{ id: ScopeSubView; label: string; Icon: typeof Compass }> = [
    { id: 'baseline', label: 'Baselines', Icon: Layers },
    { id: 'review', label: `Review Queue (${pendingProposalsCount})`, Icon: ListChecks },
    { id: 'drift', label: 'Drift & Impact', Icon: Activity },
    { id: 'dependencies', label: 'Dependency Graph', Icon: GitBranch },
    { id: 'report', label: 'Report & History', Icon: FileBarChart2 },
  ];

  const scopeEvents = activityEvents.filter((e) => e.eventType.startsWith('scope_'));

  return (
    <section aria-label="Scope Intelligence Engine" className="space-y-6">
      <div className="paper-sheet rounded-[4px] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="font-mono-meta text-xs text-[var(--ink-secondary)]">
              {scopeState.activeBaseline
                ? `Active baseline: ${scopeState.activeBaseline.name} (${scopeState.activeBaseline.approvedRequirements.length} REQs)`
                : 'No active approved baseline'}
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Scope Intelligence views"
            className="flex flex-wrap gap-1.5"
          >
            {views.map(({ id, label, Icon }) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border px-2.5 py-1.5 text-xs font-medium transition-colors',
                  view === id
                    ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === 'baseline' ? (
        <ScopeBaselinePanel
          versions={versions}
          baselines={scopeState.baselines}
          activeBaseline={scopeState.activeBaseline}
          onCreateBaseline={async (input) => {
            try {
              const created = await workspaceClient.createScopeBaseline(accessToken, {
                projectId,
                ...input,
              });
              await loadScope();
              onNotify(
                created.status === 'approved'
                  ? `Approved immutable baseline "${created.name}"`
                  : `Saved draft baseline "${created.name}"`,
              );
            } catch (err) {
              onNotify(
                err instanceof Error ? err.message : 'Unable to create scope baseline.',
                'error',
              );
            }
          }}
          onReviewBaseline={async (input) => {
            try {
              const updated = await workspaceClient.reviewScopeBaseline(accessToken, input);
              await loadScope();
              onNotify(`Baseline "${updated.name}" updated to ${updated.status}`);
            } catch (err) {
              onNotify(err instanceof Error ? err.message : 'Baseline decision failed.', 'error');
            }
          }}
        />
      ) : null}

      {view === 'review' ? (
        <ScopeChangeReviewPanel
          activeBaseline={scopeState.activeBaseline}
          proposals={scopeState.proposals}
          submissions={submissions}
          onAnalyzeChange={async (input: {
            incomingText: string;
            sourceType: ScopeChangeSourceType;
            sourceLabel?: string;
          }) => {
            try {
              const outcome = await workspaceClient.analyzeScopeChange(accessToken, {
                projectId,
                baselineId: scopeState.activeBaseline?.id,
                ...input,
              });
              await loadScope();
              const nonUnchanged = outcome.proposals.filter(
                (p) => p.classification !== 'unchanged',
              ).length;
              onNotify(
                outcome.warnings[0] ??
                  `Detected ${nonUnchanged} scope proposal(s) for owner review`,
              );
            } catch (err) {
              onNotify(
                err instanceof Error ? err.message : 'Scope change analysis failed.',
                'error',
              );
            }
          }}
          onReviewProposals={async (input) => {
            try {
              const outcome = await workspaceClient.reviewScopeProposals(accessToken, {
                projectId,
                ...input,
              });
              await Promise.all([loadScope(), onWorkspaceRefresh()]);
              onNotify(
                outcome.newVersion
                  ? `Approved changes merged into immutable brief v${outcome.newVersion.versionNumber}`
                  : 'Scope proposal review decision saved',
              );
            } catch (err) {
              onNotify(
                err instanceof Error ? err.message : 'Scope proposal review failed.',
                'error',
              );
            }
          }}
        />
      ) : null}

      {view === 'drift' ? (
        <ScopeDriftImpactPanel drift={scopeState.drift} proposals={scopeState.proposals} />
      ) : null}

      {view === 'dependencies' ? (
        <ScopeDependencyGraph snapshot={scopeState.dependencySnapshot} />
      ) : null}

      {view === 'report' ? (
        <ScopeReportPanel
          report={scopeState.report}
          scopeEvents={scopeEvents}
          onNotify={onNotify}
        />
      ) : null}
    </section>
  );
}
