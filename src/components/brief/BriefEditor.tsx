import { CheckCircle2, HelpCircle, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { TBC_PLACEHOLDER } from '@/lib/briefBuilder';
import type { ProjectBrief } from '@/lib/types';
import { EditableListSection } from './EditableListSection';

interface BriefEditorProps {
  brief: ProjectBrief;
  onChangeBrief: (updater: (prev: ProjectBrief) => ProjectBrief) => void;
  onResetDraft: () => void;
}

export function BriefEditor({ brief, onChangeBrief, onResetDraft }: BriefEditorProps) {
  function updateListField(
    field: 'objectives' | 'deliverables' | 'constraints',
    updater: (list: string[]) => string[],
  ) {
    onChangeBrief((prev) => ({
      ...prev,
      [field]: updater([...prev[field]]),
    }));
  }

  return (
    <section aria-label="Editable project brief" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="no-print paper-sheet space-y-6 rounded-[4px] p-6 lg:col-span-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
              Draft Controls
            </p>
            <h2 className="font-display mt-0.5 text-xl font-medium tracking-tight text-[var(--ink-primary)]">
              Edit brief fields
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Only Confirmed facts pre-fill. Open matters remain &ldquo;{TBC_PLACEHOLDER}&rdquo;.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onResetDraft}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset to generated draft</span>
          </Button>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="brief-overview-input"
            className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-secondary)] uppercase"
          >
            Project overview
          </label>
          <Textarea
            id="brief-overview-input"
            value={brief.summary}
            onChange={(e) => onChangeBrief((prev) => ({ ...prev, summary: e.target.value }))}
            className="min-h-[96px]"
          />
        </div>

        <EditableListSection
          idPrefix="brief-objectives"
          title="Project objectives"
          items={brief.objectives}
          addPlaceholder="Add a confirmed project objective..."
          onAdd={(val) => updateListField('objectives', (list) => [...list, val])}
          onUpdate={(idx, val) =>
            updateListField('objectives', (list) => list.map((item, i) => (i === idx ? val : item)))
          }
          onRemove={(idx) =>
            updateListField('objectives', (list) => list.filter((_, i) => i !== idx))
          }
        />

        <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-5">
          <h3 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-secondary)] uppercase">
            Confirmed requirements
          </h3>
          {brief.confirmedItems.length === 0 ? (
            <p className="border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 font-mono-meta text-xs text-[var(--ink-secondary)]">
              {TBC_PLACEHOLDER} — no confirmed requirements extracted yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
              {brief.confirmedItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-2.5 border-l-2 border-l-[var(--status-confirmed-mark)] bg-[var(--status-confirmed-bg)]/45 px-3 py-2.5 text-sm"
                >
                  <CheckCircle2
                    className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--status-confirmed-fg)]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium text-[var(--ink-primary)]">{item.label}</p>
                    {item.sourceQuote ? (
                      <p className="mt-0.5 font-display text-sm italic text-[var(--ink-secondary)]">
                        &ldquo;{item.sourceQuote}&rdquo;
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <EditableListSection
          idPrefix="brief-deliverables"
          title="Deliverables"
          items={brief.deliverables}
          addPlaceholder="Add a deliverable..."
          onAdd={(val) => updateListField('deliverables', (list) => [...list, val])}
          onUpdate={(idx, val) =>
            updateListField('deliverables', (list) =>
              list.map((item, i) => (i === idx ? val : item)),
            )
          }
          onRemove={(idx) =>
            updateListField('deliverables', (list) => list.filter((_, i) => i !== idx))
          }
        />

        <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-5">
          <label
            htmlFor="brief-timeline-input"
            className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-secondary)] uppercase"
          >
            Confirmed timeline
          </label>
          <Input
            id="brief-timeline-input"
            value={brief.timeline}
            onChange={(e) => onChangeBrief((prev) => ({ ...prev, timeline: e.target.value }))}
          />
        </div>

        <EditableListSection
          idPrefix="brief-constraints"
          title="Constraints"
          items={brief.constraints}
          addPlaceholder="Add a confirmed constraint (budget, platform, compliance)..."
          onAdd={(val) => updateListField('constraints', (list) => [...list, val])}
          onUpdate={(idx, val) =>
            updateListField('constraints', (list) =>
              list.map((item, i) => (i === idx ? val : item)),
            )
          }
          onRemove={(idx) =>
            updateListField('constraints', (list) => list.filter((_, i) => i !== idx))
          }
        />

        <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-5">
          <h3 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-secondary)] uppercase">
            Missing decisions
          </h3>
          {brief.missingDecisions.length === 0 ? (
            <p className="text-sm text-[var(--ink-secondary)]">No missing decisions flagged.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
              {brief.missingDecisions.map((decision) => (
                <li
                  key={decision.id}
                  className="flex items-start justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="flex items-start gap-2.5">
                    <HelpCircle
                      className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--ink-tertiary)]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-medium text-[var(--ink-primary)]">{decision.label}</p>
                      <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {decision.explanation}
                      </p>
                    </div>
                  </div>
                  <Badge variant="missing" className="shrink-0">
                    {TBC_PLACEHOLDER}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <aside
        aria-label="Rendered brief preview"
        className="paper-sheet space-y-6 rounded-[4px] p-6 sm:p-10 lg:col-span-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[var(--ink-primary)] pb-5">
          <div>
            <p className="font-mono-meta text-[11px] tracking-widest text-[var(--accent-primary)] uppercase">
              Client-Ready Specification
            </p>
            <h3 className="font-display mt-1 text-3xl font-medium tracking-tight text-[var(--ink-primary)]">
              Project Brief Document
            </h3>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Prepared strictly from verified source statements
            </p>
          </div>
          <Badge variant="outline" className="capitalize">
            {brief.projectType}
          </Badge>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] text-base leading-relaxed">
          <section className="space-y-2 pb-5">
            <h4 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
              01 · Project overview
            </h4>
            <p className="whitespace-pre-wrap text-[var(--ink-primary)]">
              {brief.summary.trim() || TBC_PLACEHOLDER}
            </p>
          </section>

          <section className="space-y-2 py-5">
            <h4 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
              02 · Project objectives
            </h4>
            <ul className="list-disc space-y-1.5 pl-5 text-[var(--ink-primary)]">
              {brief.objectives.length > 0 ? (
                brief.objectives.map((obj, idx) => <li key={idx}>{obj}</li>)
              ) : (
                <li className="text-[var(--ink-tertiary)] italic">{TBC_PLACEHOLDER}</li>
              )}
            </ul>
          </section>

          <section className="space-y-2 py-5">
            <h4 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
              03 · Deliverables
            </h4>
            <ul className="list-disc space-y-1.5 pl-5 text-[var(--ink-primary)]">
              {brief.deliverables.length > 0 ? (
                brief.deliverables.map((deliv, idx) => <li key={idx}>{deliv}</li>)
              ) : (
                <li className="text-[var(--ink-tertiary)] italic">{TBC_PLACEHOLDER}</li>
              )}
            </ul>
          </section>

          <section className="space-y-2 py-5">
            <h4 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
              04 · Timeline and constraints
            </h4>
            <p className="text-[var(--ink-primary)]">
              <span className="font-semibold">Timeline:</span>{' '}
              <span className={brief.timeline.trim() ? '' : 'text-[var(--ink-tertiary)] italic'}>
                {brief.timeline.trim() || TBC_PLACEHOLDER}
              </span>
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-[var(--ink-primary)]">
              {brief.constraints.length > 0 ? (
                brief.constraints.map((c, idx) => <li key={idx}>{c}</li>)
              ) : (
                <li className="text-[var(--ink-tertiary)] italic">{TBC_PLACEHOLDER}</li>
              )}
            </ul>
          </section>

          <section className="space-y-2 pt-5">
            <h4 className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
              05 · Open decisions ({brief.missingDecisions.length})
            </h4>
            <ul className="list-disc space-y-1.5 pl-5 text-[var(--ink-primary)]">
              {brief.missingDecisions.length > 0 ? (
                brief.missingDecisions.map((m) => (
                  <li key={m.id}>
                    <span>{m.label}: </span>
                    <span className="font-mono-meta text-sm text-[var(--ink-tertiary)] italic">
                      {TBC_PLACEHOLDER}
                    </span>
                  </li>
                ))
              ) : (
                <li className="text-[var(--ink-secondary)]">None</li>
              )}
            </ul>
          </section>
        </div>
      </aside>
    </section>
  );
}
