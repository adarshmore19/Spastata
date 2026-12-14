import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { ClientPortalView, ClientSubmission } from '@/lib/types';
import { apiWorkspaceClient, type WorkspaceClient } from '@/services/workspaceClient';

interface ClientPortalPageProps {
  token: string;
  workspaceClient?: WorkspaceClient;
}

export function ClientPortalPage({
  token,
  workspaceClient = apiWorkspaceClient,
}: ClientPortalPageProps) {
  const [portal, setPortal] = useState<ClientPortalView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [responderName, setResponderName] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [reqDecisions, setReqDecisions] = useState<
    Record<string, { decision: 'approved' | 'rejected' | 'suggested_edit'; note?: string }>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    submissionId: string;
    proposalCount: number;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    void workspaceClient
      .getPortal(token)
      .then((data) => {
        if (mounted) setPortal(data);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to load shared project portal.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [token, workspaceClient]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!portal || !responderName.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      const answerPayload: ClientSubmission['answers'] = portal.questions.map((q) => ({
        questionId: q.id,
        questionText: q.question,
        answer: answers[q.id]?.trim() ?? '',
      }));

      const decisionPayload: ClientSubmission['requirementDecisions'] = Object.entries(
        reqDecisions,
      ).map(([requirementId, val]) => ({
        requirementId,
        decision: val.decision,
        note: val.note,
      }));

      const res = await workspaceClient.submitPortal(token, {
        responderName: responderName.trim(),
        answers: answerPayload,
        additionalNotes: additionalNotes.trim(),
        requirementDecisions: decisionPayload,
      });

      setSubmittedResult({
        submissionId: res.submissionId,
        proposalCount: res.proposalCount,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit response.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-8">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-xl font-medium">Spastata</span>
            <span className="font-mono-meta text-[11px] tracking-wider text-[var(--ink-tertiary)] uppercase">
              Client Scope Review Portal
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono-meta text-xs text-[var(--ink-secondary)]">
            <Lock className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Token-verified · No account needed</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-8">
        {loading ? (
          <div className="paper-sheet rounded-[4px] p-8 text-center text-sm text-[var(--ink-secondary)]">
            Verifying client portal link...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="paper-sheet flex items-start gap-3 rounded-[4px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-6 text-sm text-[var(--status-danger-fg)]"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="font-display text-lg font-medium">Share link unavailable</h1>
              <p className="mt-1">{error}</p>
            </div>
          </div>
        ) : portal ? (
          <>
            <section className="paper-sheet rounded-[4px] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
                <div>
                  <p className="font-mono-meta text-[11px] tracking-widest text-[var(--ink-tertiary)] uppercase">
                    Shared Project Summary
                  </p>
                  <h1 className="font-display mt-0.5 text-2xl font-medium text-[var(--ink-primary)]">
                    {portal.projectName}
                  </h1>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{portal.projectType}</Badge>
                  <Badge variant="outline">
                    Expires {new Date(portal.expiresAt).toLocaleDateString()}
                  </Badge>
                </div>
              </div>

              {portal.projectDescription ? (
                <p className="mt-3 text-sm text-[var(--ink-secondary)]">
                  {portal.projectDescription}
                </p>
              ) : null}
              <p className="mt-3 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 p-3.5 text-sm">
                <span className="font-semibold">Current brief summary: </span>
                {portal.briefSummary}
              </p>
            </section>

            {submittedResult ? (
              <section
                role="status"
                className="paper-sheet rounded-[4px] border border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] p-6"
              >
                <div className="flex items-start gap-3 text-[var(--status-confirmed-fg)]">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-lg font-medium">
                      Response submitted for owner review
                    </h2>
                    <p className="mt-1 text-sm">
                      Thank you! Generated {submittedResult.proposalCount} proposed change item(s)
                      (ref <code>{submittedResult.submissionId}</code>). Existing approved scope
                      remains unchanged until the project owner confirms your updates.
                    </p>
                  </div>
                </div>
              </section>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
                <section className="paper-sheet rounded-[4px] p-6">
                  <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                    Confirmed requirements ({portal.confirmedRequirements.length})
                  </h2>
                  {portal.confirmedRequirements.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                      No requirements confirmed yet.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                      {portal.confirmedRequirements.map((req) => {
                        const selected = reqDecisions[req.id]?.decision;
                        return (
                          <li key={req.id} className="space-y-2 py-3 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono-meta rounded-[2px] border border-[var(--border-hairline)] px-1.5 py-0.5 text-[11px] font-semibold">
                                  {req.id}
                                </span>
                                <span className="font-medium">{req.label}</span>
                              </div>
                              {portal.permissions.approveRequirements ? (
                                <div className="flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={selected === 'approved' ? 'default' : 'outline'}
                                    onClick={() =>
                                      setReqDecisions((prev) => ({
                                        ...prev,
                                        [req.id]: { decision: 'approved' },
                                      }))
                                    }
                                  >
                                    Confirm
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={selected === 'rejected' ? 'destructive' : 'outline'}
                                    onClick={() =>
                                      setReqDecisions((prev) => ({
                                        ...prev,
                                        [req.id]: { decision: 'rejected' },
                                      }))
                                    }
                                  >
                                    Flag / Change
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                            <p className="font-display text-sm italic text-[var(--ink-secondary)]">
                              &ldquo;{req.sourceQuote}&rdquo;
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {portal.unresolvedDecisions.length > 0 ? (
                  <section className="paper-sheet rounded-[4px] p-6">
                    <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                      Open decisions ({portal.unresolvedDecisions.length})
                    </h2>
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--ink-secondary)]">
                      {portal.unresolvedDecisions.map((item) => (
                        <li key={item.id}>{item.label}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {portal.permissions.answerQuestions ? (
                  <section className="paper-sheet space-y-4 rounded-[4px] p-6">
                    <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                      Submit clarifications
                    </h2>

                    <div className="space-y-1">
                      <label htmlFor="portal-responder-name" className="text-xs font-medium">
                        Your name
                      </label>
                      <Input
                        id="portal-responder-name"
                        required
                        value={responderName}
                        onChange={(e) => setResponderName(e.target.value)}
                        placeholder="e.g. Sarah (Client)"
                      />
                    </div>

                    {portal.questions.map((q) => (
                      <div key={q.id} className="space-y-1">
                        <label htmlFor={`portal-q-${q.id}`} className="text-xs font-medium">
                          [{q.priority.toUpperCase()}] {q.question}
                        </label>
                        <Textarea
                          id={`portal-q-${q.id}`}
                          value={answers[q.id] ?? ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Your answer..."
                          className="min-h-[68px]"
                        />
                      </div>
                    ))}

                    <div className="space-y-1">
                      <label htmlFor="portal-extra-notes" className="text-xs font-medium">
                        Additional scope notes or updates
                      </label>
                      <Textarea
                        id="portal-extra-notes"
                        value={additionalNotes}
                        onChange={(e) => setAdditionalNotes(e.target.value)}
                        placeholder="Any updated page counts, dates, or content responsibilities..."
                        className="min-h-[80px]"
                      />
                    </div>

                    <div className="flex justify-end">
                      <Button type="submit" disabled={submitting || !responderName.trim()}>
                        <Send className="h-4 w-4" aria-hidden="true" />
                        <span>{submitting ? 'Submitting...' : 'Submit response'}</span>
                      </Button>
                    </div>
                  </section>
                ) : null}
              </form>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
