import { useState } from 'react';
import { Info } from 'lucide-react';
import type { MissingDecision, Requirement } from '@/lib/types';
import { OriginalRequestViewer } from './OriginalRequestViewer';
import { RequirementCard } from './RequirementCard';
import { RequirementTabs, type RequirementFilterTab } from './RequirementTabs';

interface AnalysisWorkspaceProps {
  originalText: string;
  requirements: readonly Requirement[];
  missingDecisions: readonly MissingDecision[];
  warnings: readonly string[];
  activeRequirementId: string | null;
  onSelectRequirement: (id: string) => void;
  onUpdateRequirement: (
    id: string,
    patch: { label?: string; suggestedClarification?: string },
  ) => void;
}

export function AnalysisWorkspace({
  originalText,
  requirements,
  missingDecisions,
  warnings,
  activeRequirementId,
  onSelectRequirement,
  onUpdateRequirement,
}: AnalysisWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<RequirementFilterTab>('all');

  const confirmed = requirements.filter((item) => item.classification === 'Confirmed');
  const unclear = requirements.filter((item) => item.classification === 'Unclear');

  const counts = {
    all: requirements.length + missingDecisions.length,
    Confirmed: confirmed.length,
    Unclear: unclear.length,
    Missing: missingDecisions.length,
  };

  const visibleItems: Array<Requirement | MissingDecision> =
    activeTab === 'Confirmed'
      ? confirmed
      : activeTab === 'Unclear'
        ? unclear
        : activeTab === 'Missing'
          ? [...missingDecisions]
          : [...confirmed, ...unclear, ...missingDecisions];

  return (
    <div className="space-y-5">
      {warnings.length > 0 ? (
        <div
          role="status"
          className="flex items-start gap-2.5 border border-[var(--border-hairline)] border-l-2 border-l-[var(--accent-primary)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--ink-secondary)]"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <span>{warnings.join(' ')}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <OriginalRequestViewer
            originalText={originalText}
            requirements={requirements}
            activeRequirementId={activeRequirementId}
            onSelectRequirement={onSelectRequirement}
          />
        </div>

        <section
          aria-label="Extracted requirements and missing decisions"
          className="paper-sheet rounded-[4px] p-6 lg:col-span-7"
        >
          <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
                Proofing Ledger
              </p>
              <h2 className="font-display mt-0.5 text-xl font-medium tracking-tight text-[var(--ink-primary)]">
                Audit &amp; review items
              </h2>
            </div>
            <RequirementTabs activeTab={activeTab} counts={counts} onChange={setActiveTab} />
          </div>

          {visibleItems.length === 0 ? (
            <div
              role="status"
              className="mt-4 border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--ink-secondary)]"
            >
              No items classified under {activeTab}.
            </div>
          ) : (
            <div
              role="tabpanel"
              className="mt-4 divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]"
            >
              {visibleItems.map((item) => (
                <RequirementCard
                  key={item.id}
                  item={item}
                  isActive={activeRequirementId === item.id}
                  onSelect={onSelectRequirement}
                  onUpdateRequirement={onUpdateRequirement}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
