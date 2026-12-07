import { useRef } from 'react';
import { cn } from '@/lib/utils';

export type RequirementFilterTab = 'all' | 'Confirmed' | 'Unclear' | 'Missing';

interface RequirementTabsProps {
  activeTab: RequirementFilterTab;
  counts: {
    all: number;
    Confirmed: number;
    Unclear: number;
    Missing: number;
  };
  onChange: (tab: RequirementFilterTab) => void;
}

const TAB_CONFIG: ReadonlyArray<{
  id: RequirementFilterTab;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'Confirmed', label: 'Confirmed' },
  { id: 'Unclear', label: 'Unclear' },
  { id: 'Missing', label: 'Missing' },
];

export function RequirementTabs({ activeTab, counts, onChange }: RequirementTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (index + direction + TAB_CONFIG.length) % TAB_CONFIG.length;
    const nextTab = TAB_CONFIG[nextIndex];
    if (nextTab) {
      onChange(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label="Filter requirements by classification"
      className="flex flex-wrap items-center gap-1 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1"
    >
      {TAB_CONFIG.map(({ id, label }, index) => {
        const isSelected = activeTab === id;
        return (
          <button
            key={id}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onChange(id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none',
              isSelected
                ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
            )}
          >
            <span>{label}</span>
            <span
              className={cn(
                'font-mono-meta text-[11px]',
                isSelected ? 'text-[var(--bg-surface)]/75' : 'text-[var(--ink-tertiary)]',
              )}
            >
              {counts[id]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
