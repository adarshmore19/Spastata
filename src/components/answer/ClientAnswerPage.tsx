import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Copy, Lock, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  ANSWER_SHEET_RETURN_INSTRUCTION,
  copyTextWithFallback,
  decodeAnswerSheetFragment,
  formatAnswerSheetReply,
} from '@/lib/answerSheet';

export function ClientAnswerPage() {
  const [hashFragment, setHashFragment] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hash : '',
  );
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleHashChange = () => {
      setHashFragment(window.location.hash);
      setCopied(false);
      setCopyError(null);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const decoded = useMemo(() => decodeAnswerSheetFragment(hashFragment), [hashFragment]);

  const formattedReply = useMemo(() => {
    if (!decoded.ok) return '';
    return formatAnswerSheetReply(decoded.payload.questions, answers);
  }, [answers, decoded]);

  async function handleCopyReply() {
    if (!formattedReply) return;
    setCopyError(null);
    const ok = await copyTextWithFallback(formattedReply);
    if (ok) {
      setCopied(true);
    } else {
      setCopied(false);
      setCopyError(
        'Automatic clipboard copy was blocked by the browser. Select the formatted reply box below and copy it manually.',
      );
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <a
        href="#answer-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[2px] focus:bg-[var(--ink-primary)] focus:px-3 focus:py-2 focus:text-xs focus:text-[var(--bg-surface)]"
      >
        Skip to clarification questions
      </a>

      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-lg font-medium tracking-tight text-[var(--ink-primary)]">
              Spastata
            </span>
            <Badge variant="outline">Client Answer Sheet</Badge>
          </div>
          <span className="inline-flex items-center gap-1 font-mono-meta text-[11px] text-[var(--ink-secondary)]">
            <Lock className="h-3 w-3" aria-hidden="true" />
            <span>No login required</span>
          </span>
        </div>
      </header>

      <main id="answer-main" className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:py-10">
        {!decoded.ok ? (
          <section
            aria-label="Invalid or missing answer sheet link"
            role="alert"
            className="paper-sheet space-y-3 rounded-[4px] border border-[var(--status-danger-border)] p-6"
          >
            <div className="flex items-center gap-2 text-[var(--status-danger-fg)]">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h1 className="font-display text-xl font-medium">
                Unable to load clarification questions
              </h1>
            </div>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{decoded.message}</p>
            <p className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
              Error code: {decoded.errorCode}
            </p>
          </section>
        ) : (
          <>
            <section className="paper-sheet space-y-3 rounded-[4px] p-5 sm:p-6">
              <p className="font-mono-meta text-[11px] tracking-widest text-[var(--accent-primary)] uppercase">
                Clarification Questions ({decoded.payload.projectType})
              </p>
              <h1 className="font-display text-2xl font-medium tracking-tight text-[var(--ink-primary)]">
                {decoded.payload.title || 'Project Clarification Answer Sheet'}
              </h1>
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                Answer any questions you know right now. All questions are optional—leave items
                blank if still undecided, then copy the formatted response below.
              </p>
              <div
                role="note"
                className="flex items-start gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs text-[var(--ink-secondary)]"
              >
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-confirmed-fg)]"
                  aria-hidden="true"
                />
                <span>
                  Privacy note: Questions were delivered inside this page&apos;s URL fragment (
                  <code className="font-mono-meta">#</code>) and stay in your browser without
                  sending answers to a database. Shared URLs still appear in your browser history.
                </span>
              </div>
            </section>

            <form
              aria-label="Client question responses"
              onSubmit={(e) => {
                e.preventDefault();
                void handleCopyReply();
              }}
              className="space-y-4"
            >
              {decoded.payload.questions.map((q) => {
                const inputId = `answer-input-${q.id}`;
                const helpId = `answer-help-${q.id}`;
                return (
                  <div key={q.id} className="paper-sheet space-y-2.5 rounded-[4px] p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{q.id}</Badge>
                      {q.priority ? (
                        <Badge
                          variant={
                            q.priority === 'high'
                              ? 'destructive'
                              : q.priority === 'medium'
                                ? 'unclear'
                                : 'missing'
                          }
                        >
                          {q.priority} priority
                        </Badge>
                      ) : null}
                      {q.optional ? (
                        <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                          Optional
                        </span>
                      ) : null}
                    </div>

                    <label
                      htmlFor={inputId}
                      className="block text-base font-medium leading-snug text-[var(--ink-primary)]"
                    >
                      {q.question}
                    </label>

                    {q.context ? (
                      <p
                        id={helpId}
                        className="text-xs leading-relaxed text-[var(--ink-secondary)]"
                      >
                        {q.context}
                      </p>
                    ) : null}

                    <Textarea
                      id={inputId}
                      aria-describedby={q.context ? helpId : undefined}
                      value={answers[q.id] ?? ''}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      placeholder="Type your answer here, or leave blank if still undecided..."
                      className="min-h-[88px] text-sm"
                    />
                  </div>
                );
              })}

              <section
                aria-label="Formatted reply output"
                className="paper-sheet space-y-4 rounded-[4px] p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-medium text-[var(--ink-primary)]">
                      Formatted reply for freelancer
                    </h2>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      Ready to paste directly into Spastata&apos;s Client Reply review workflow.
                    </p>
                  </div>
                  <Button type="submit" className="min-h-[44px] px-4">
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>{copied ? 'Reply copied' : 'Copy Reply'}</span>
                  </Button>
                </div>

                <label htmlFor="generated-client-reply" className="sr-only">
                  Generated SPASTATA CLIENT REPLY text
                </label>
                <Textarea
                  id="generated-client-reply"
                  readOnly
                  value={formattedReply}
                  className="min-h-[180px] font-mono text-xs leading-relaxed"
                />

                {copied ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-start gap-2 rounded-[2px] border border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] px-3.5 py-3 text-sm text-[var(--status-confirmed-fg)]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{ANSWER_SHEET_RETURN_INSTRUCTION}</span>
                  </div>
                ) : null}

                {copyError ? (
                  <div
                    role="alert"
                    className="rounded-[2px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger-fg)]"
                  >
                    {copyError}
                  </div>
                ) : null}
              </section>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
