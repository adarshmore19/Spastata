import { useState } from 'react';
import { Check, Copy, Link2, Lock, Pencil, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { buildAnswerSheetUrl, copyTextWithFallback } from '@/lib/answerSheet';
import type { ClientQuestion, ProjectType, QuestionPriority } from '@/lib/types';

interface ClientQuestionsProps {
  questions: readonly ClientQuestion[];
  projectType?: ProjectType;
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
  projectType = 'website',
  relatedLabels,
  onUpdateQuestion,
  onNotify,
}: ClientQuestionsProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [answerSheetUrl, setAnswerSheetUrl] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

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

    const ok = await copyTextWithFallback(formatted);
    if (ok) {
      onNotify(`Copied ${label} to clipboard`);
    } else {
      onNotify(`Could not copy ${label}.`, 'error');
    }
  }

  async function handleGenerateAnswerSheet() {
    const targetQuestions = selectedQuestions.length > 0 ? selectedQuestions : questions;
    if (targetQuestions.length === 0) return;
    setSheetError(null);
    try {
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'https://spastata.vercel.app';
      const url = buildAnswerSheetUrl(origin, projectType, targetQuestions, relatedLabels);
      setAnswerSheetUrl(url);
      await copyTextWithFallback(url);
      onNotify(
        `Generated client answer sheet link (${targetQuestions.length} question(s)) in URL fragment`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate answer sheet link.';
      setSheetError(msg);
      onNotify(msg, 'error');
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
  const questionCodeById = new Map<string, string>(
    questions.map((q, idx) => [
      q.id,
      /^Q-\d{3,}$/i.test(q.id) ? q.id.toUpperCase() : `Q-${String(idx + 1).padStart(3, '0')}`,
    ]),
  );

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
            onClick={() => void handleGenerateAnswerSheet()}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Generate Answer Sheet Link (
              {selectedQuestions.length > 0 ? selectedQuestions.length : questions.length})
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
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
          {questions.length > 0 ? (
            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                className="cursor-pointer font-mono-meta text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
                onClick={() => setSelectedIds(new Set(questions.map((q) => q.id)))}
              >
                Select all
              </button>
              <button
                type="button"
                className="cursor-pointer font-mono-meta text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear selection
              </button>
            </div>
          ) : null}
        </div>

        {sheetError ? (
          <div
            role="alert"
            className="rounded-[2px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger-fg)]"
          >
            {sheetError}
          </div>
        ) : null}

        {answerSheetUrl ? (
          <div
            data-testid="generated-answer-sheet-box"
            className="space-y-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
          >
            <div className="flex items-center gap-1.5 font-mono-meta font-semibold text-[var(--ink-primary)] uppercase">
              <Lock className="h-3 w-3 text-[var(--status-confirmed-fg)]" aria-hidden="true" />
              <span>Zero-server #fragment link</span>
            </div>
            <label htmlFor="answer-sheet-share-url" className="sr-only">
              Generated client answer sheet URL
            </label>
            <Input
              id="answer-sheet-share-url"
              readOnly
              value={answerSheetUrl}
              className="font-mono text-[11px]"
            />
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  void copyTextWithFallback(answerSheetUrl).then((ok) => {
                    onNotify(
                      ok
                        ? 'Copied answer sheet link to clipboard'
                        : 'Copy answer sheet link manually',
                      ok ? 'default' : 'error',
                    );
                  });
                }}
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy link</span>
              </Button>
              <a
                href={answerSheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono-meta text-[11px] text-[var(--accent-primary)] underline"
              >
                Open sheet
              </a>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
              Questions live only in the URL <code className="font-mono-meta">#fragment</code> and
              are not sent to the server. Note that shared URLs still remain in browser history or
              screenshots.
            </p>
          </div>
        ) : null}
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
                                      <span className="mr-2 font-mono-meta text-xs text-[var(--ink-tertiary)]">
                                        {questionCodeById.get(q.id)}
                                      </span>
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
