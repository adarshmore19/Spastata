import { useState } from 'react';
import { Info, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import type {
  AnalysisTrustSummary,
  ApprovalStatus,
  ConflictResolutionStatus,
  ContradictionFinding,
  DetectionOrigin,
  MissingDecision,
  Requirement,
  ReviewLevel,
  SourceSpan,
} from '@/lib/types';
import { ConflictAnalysisPanel } from './ConflictAnalysisPanel';
import { OriginalRequestViewer, type FocusedEvidenceQuote } from './OriginalRequestViewer';
import { RequirementCard } from './RequirementCard';
import { RequirementTabs, type RequirementFilterTab } from './RequirementTabs';
import { TrustSummary } from './TrustSummary';

export type OriginFilter = 'all' | DetectionOrigin;

interface AnalysisWorkspaceProps {
  originalText: string;
  requirements: readonly Requirement[];
  missingDecisions: readonly MissingDecision[];
  conflicts?: readonly ContradictionFinding[];
  trustSummary?: AnalysisTrustSummary | null;
  reviewLevel?: ReviewLevel;
  warnings: readonly string[];
  activeRequirementId: string | null;
  onSelectRequirement: (id: string) => void;
  onUpdateRequirement: (
    id: string,
    patch: { label?: string; suggestedClarification?: string },
  ) => void;
  onSetRequirementApproval?: (id: string, status: ApprovalStatus) => void;
  onResolveConflict?: (id: string, status: ConflictResolutionStatus, note: string) => void;
}

export function AnalysisWorkspace({
  originalText,
  requirements,
  missingDecisions,
  conflicts = [],
  trustSummary,
  reviewLevel = 'rules_only',
  warnings,
  activeRequirementId,
  onSelectRequirement,
  onUpdateRequirement,
  onSetRequirementApproval,
  onResolveConflict,
}: AnalysisWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<RequirementFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [focusedQuote, setFocusedQuote] = useState<FocusedEvidenceQuote | null>(null);

  function handleSelectRequirement(id: string) {
    setFocusedQuote(null);
    onSelectRequirement(id);
  }

  function handleLocateConflictQuote(quote: string, span?: SourceSpan, label = 'Conflict quote') {
    setFocusedQuote({ quote, span, label });
  }

  const confirmed = requirements.filter((item) => item.classification === 'Confirmed');
  const unclear = requirements.filter((item) => item.classification === 'Unclear');

  const counts = {
    all: requirements.length + missingDecisions.length,
    Confirmed: confirmed.length,
    Unclear: unclear.length,
    Missing: missingDecisions.length,
  };

  const tabItems: Array<Requirement | MissingDecision> =
    activeTab === 'Confirmed'
      ? confirmed
      : activeTab === 'Unclear'
        ? unclear
        : activeTab === 'Missing'
          ? [...missingDecisions]
          : [...confirmed, ...unclear, ...missingDecisions];

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleItems = tabItems.filter((item) => {
    if (originFilter !== 'all') {
      if (item.classification === 'Missing') return false;
      const itemOrigin = (item as Requirement).origin ?? 'Rules';
      if (itemOrigin !== originFilter) return false;
    }

    if (!normalizedQuery) return true;
    const quoteText = item.sourceQuote ?? '';
    return (
      item.id.toLowerCase().includes(normalizedQuery) ||
      item.label.toLowerCase().includes(normalizedQuery) ||
      item.category.toLowerCase().includes(normalizedQuery) ||
      quoteText.toLowerCase().includes(normalizedQuery)
    );
  });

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

      {trustSummary ? <TrustSummary summary={trustSummary} reviewLevel={reviewLevel} /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <OriginalRequestViewer
            originalText={originalText}
            requirements={requirements}
            activeRequirementId={activeRequirementId}
            focusedQuote={focusedQuote}
            onSelectRequirement={handleSelectRequirement}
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

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-tertiary)]"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search requirements by ID or description"
                placeholder="Search by ID (e.g. REQ-001), quote, or description..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="origin-filter-select"
                className="font-mono-meta text-[11px] text-[var(--ink-tertiary)] uppercase"
              >
                Origin
              </label>
              <select
                id="origin-filter-select"
                value={originFilter}
                onChange={(e) => setOriginFilter(e.target.value as OriginFilter)}
                className="h-9 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 font-mono-meta text-xs text-[var(--ink-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none"
              >
                <option value="all">All origins</option>
                <option value="Rules">Rules</option>
                <option value="AI">AI</option>
                <option value="User">User</option>
              </select>
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div
              role="status"
              className="mt-4 border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--ink-secondary)]"
            >
              No matching items found under {activeTab}.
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
                  onSelect={handleSelectRequirement}
                  onUpdateRequirement={onUpdateRequirement}
                  onSetApproval={onSetRequirementApproval}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <ConflictAnalysisPanel
        conflicts={conflicts}
        onResolveConflict={onResolveConflict ?? (() => undefined)}
        onLocateQuote={handleLocateConflictQuote}
      />
    </div>
  );
}
