import { ChevronDown } from 'lucide-react';
import type { ProjectType } from '@/lib/types';

const PROJECT_TYPE_OPTIONS: ReadonlyArray<{ value: ProjectType; label: string }> = [
  { value: 'website', label: 'Website' },
  { value: 'app', label: 'Application' },
  { value: 'design', label: 'Design' },
  { value: 'content', label: 'Content' },
  { value: 'other', label: 'Other' },
];

interface ProjectTypeSelectorProps {
  value: ProjectType;
  onChange: (value: ProjectType) => void;
  disabled?: boolean;
}

export function ProjectTypeSelector({
  value,
  onChange,
  disabled = false,
}: ProjectTypeSelectorProps) {
  return (
    <div className="flex items-center gap-2.5">
      <label
        htmlFor="project-type-select"
        className="font-mono-meta text-xs font-medium tracking-wider whitespace-nowrap text-[var(--ink-secondary)] uppercase"
      >
        Project type
      </label>
      <div className="relative">
        <select
          id="project-type-select"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value as ProjectType)}
          className="h-10 w-40 cursor-pointer appearance-none rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] pr-8 pl-3 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] focus-visible:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          {PROJECT_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-secondary)]"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
