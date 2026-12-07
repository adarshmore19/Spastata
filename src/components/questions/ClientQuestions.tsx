import { useState } from 'react';
import { Check, Copy, Pencil, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { ClientQuestion, QuestionPriority } from '@/lib/types';

interface ClientQuestionsProps {
  questions: readonly ClientQuestion[];
  relatedLabels: ReadonlyMap<string, string>;
  onUpdateQuestion: (id: string, questionText: string) => void;
  onNotify: (title: string, tone?: 'default' | 'error') => void;
}

const PRIORITY_GROUPS: ReadonlyArray<{
  priority: QuestionPriority;
  index: string;
  heading: string;
  badgeVariant: 'destructive' | 'unclear' | 'missing';
}> = [
  { priority: 'high', index: '01', heading: 'High priority', badgeVariant: 'destructive' },
  { priority: 'medium', index: '02', heading: 'Medium priority', badgeVariant: 'unclear' },
  { priority: 'low', index: '03', heading: 'Low priority', badgeVariant: 'missing' },
];

export function ClientQuestions({
  questions,
  relatedLabels,
  onUpdateQuestion,
  onNotify,
}: ClientQuestionsProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');

  function toggleSelection(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function copyQuestions(list: readonly ClientQuestion[], label: string) {
    if (list.length === 0) return;
    const formatted = list
      .map((q, idx) => `${idx + 1}. [${q.priority.toUpperCase()}] ${q.question}`)
      .join('\n');

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(formatted);
      onNotify(`Copied ${label} to clipboard`);
    } catch {
      onNotify(`Could not copy ${label}.`, 'error');
    }
  }

  function startEdit(q: ClientQuestion) {
    setEditingId(q.id);
    setDraftText(q.question);
  }

  function saveEdit(id: string) {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    onUpdateQuestion(id, trimmed);
    setEditingId(null);
  }

  const selectedQuestions = questions.filter((q) => selectedIds.has(q.id));

  return (
    <section
      aria-label="Prioritized client questions"
      className="grid grid-cols-1 gap-6 lg:grid-cols-12"
    >
      <aside className="paper-sheet space-y-5 rounded-[4px] p-6 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
        <div className="border-b border-[var(--border-hairline)] pb-4">
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--accent-primary)] uppercase">
            Client Follow-Up
          </p>
          <h2 className="font-display mt-1 text-2xl font-medium tracking-tight text-[var(--ink-primary)]">
            Client questions
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Ordered by urgency so open decisions are settled before quoting or committing scope.
          </p>
        </div>

        <dl className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] text-sm">
          {PRIORITY_GROUPS.map((group) => {
            const count = questions.filter((q) => q.priority === group.priority).length;
            return (
              <div key={group.priority} className="flex items-center justify-between py-2.5">
                <dt className="text-[var(--ink-secondary)]">{group.heading}</dt>
                <dd className="font-mono-meta font-semibold text-[var(--ink-primary)]">{count}</dd>
              </div>
            );
          })}
        </dl>

        <div className="no-print flex flex-col gap-2">
          <Button
            type="button"
            disabled={questions.length === 0}
            onClick={() => void copyQuestions(questions, 'all client questions')}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy all</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={selectedQuestions.length === 0}
            onClick={() =>
              void copyQuestions(
                selectedQuestions,
                `${selectedQuestions.length} selected question(s)`,
              )
            }
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy selected ({selectedQuestions.length})</span>
          </Button>
        </div>
      </aside>

      <div className="paper-sheet rounded-[4px] p-6 lg:col-span-8">
        {questions.length === 0 ? (
          <p className="border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-6 text-sm text-[var(--ink-secondary)]">
            No open client questions.
          </p>
        ) : (
          <div className="space-y-8">
            {PRIORITY_GROUPS.map((group) => {
              const items = questions.filter((q) => q.priority === group.priority);
              if (items.length === 0) return null;

              return (
                <div key={group.priority} className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                      {group.index}
                    </span>
                    <Badge variant={group.badgeVariant}>{group.heading}</Badge>
                    <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                      ({items.length})
                    </span>
                  </div>

                  <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                    {items.map((q) => {
                      const isEditing = editingId === q.id;
                      const relatedLabel = q.relatedItemId
                        ? relatedLabels.get(q.relatedItemId)
                        : undefined;

                      return (
                        <li key={q.id} className="py-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 flex-1 items-start gap-3.5">
                              <input
                                id={`select-question-${q.id}`}
                                type="checkbox"
                                checked={selectedIds.has(q.id)}
                                onChange={() => toggleSelection(q.id)}
                                aria-label={`Select question: ${q.question}`}
                                className="no-print mt-1.5 h-4 w-4 cursor-pointer rounded-[2px] border-[var(--border-strong)] accent-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                              />

                              <div className="min-w-0 flex-1 space-y-1.5">
                                {isEditing ? (
                                  <div className="space-y-2.5">
                                    <label htmlFor={`edit-question-${q.id}`} className="sr-only">
                                      Edit client question
                                    </label>
                                    <Textarea
                                      id={`edit-question-${q.id}`}
                                      value={draftText}
                                      onChange={(e) => setDraftText(e.target.value)}
                                      className="min-h-[80px]"
                                    />
                                    <div className="flex items-center gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => saveEdit(q.id)}
                                      >
                                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Save</span>
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setEditingId(null)}
                                      >
                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Cancel</span>
                                      </Button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <p className="text-base font-medium leading-snug text-[var(--ink-primary)]">
                                      {q.question}
                                    </p>
                                    {relatedLabel ? (
                                      <p className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                                        Linked:{' '}
                                        <span className="font-medium text-[var(--ink-primary)]">
                                          {relatedLabel}
                                        </span>
                                      </p>
                                    ) : null}
                                    <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                                      {q.explanation}
                                    </p>
                                  </>
                                )}
                              </div>
                            </div>

                            {!isEditing ? (
                              <div className="no-print flex shrink-0 items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Edit question ${q.id}`}
                                  onClick={() => startEdit(q)}
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Copy question: ${q.question}`}
                                  onClick={() => void copyQuestions([q], 'question')}
                                >
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
