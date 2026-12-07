import { AlertCircle, ArrowUpRight, Eraser, Loader2, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { DEFAULT_MAX_INPUT_CHARS } from '@/lib/schemas';
import type { ProjectType } from '@/lib/types';
import { cn } from '@/lib/utils';
import { SAMPLE_SCENARIOS, type MockScenario } from '@/services/mockAnalyzer';
import { ProjectTypeSelector } from './ProjectTypeSelector';

interface RequestInputProps {
  text: string;
  projectType: ProjectType;
  isLoading: boolean;
  isCompact: boolean;
  validationError: string | null;
  onTextChange: (value: string) => void;
  onProjectTypeChange: (value: ProjectType) => void;
  onAnalyze: () => void;
  onRunDemo?: () => void;
  onClear: () => void;
  onLoadScenario: (scenario: MockScenario) => void;
}

export function RequestInput({
  text,
  projectType,
  isLoading,
  isCompact,
  validationError,
  onTextChange,
  onProjectTypeChange,
  onAnalyze,
  onRunDemo,
  onClear,
  onLoadScenario,
}: RequestInputProps) {
  const charCount = text.length;
  const isOverLimit = charCount > DEFAULT_MAX_INPUT_CHARS;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onAnalyze();
  }

  return (
    <section
      aria-label="Client project request input"
      className={cn(
        'no-print paper-sheet rounded-[4px] transition-all',
        isCompact ? 'p-4 sm:p-5' : 'animate-enter flex h-full flex-col justify-between p-6 sm:p-8',
      )}
    >
      <form onSubmit={handleSubmit} className="flex h-full flex-col justify-between gap-5">
        <div className="space-y-5">
          <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-xl">
              {!isCompact ? (
                <p className="font-mono-meta mb-2 text-[11px] tracking-widest text-[var(--accent-primary)] uppercase">
                  Client Intake · Verbatim Audit
                </p>
              ) : null}
              <h1
                className={cn(
                  'font-display font-medium tracking-tight text-[var(--ink-primary)]',
                  isCompact
                    ? 'text-xl leading-snug'
                    : 'text-[clamp(1.85rem,2.6vw,2.35rem)] leading-[1.12]',
                )}
              >
                Turn a vague project request into a clear, editable brief
              </h1>
              {!isCompact ? (
                <p className="mt-2.5 text-base leading-relaxed text-[var(--ink-secondary)]">
                  Paste the raw email, Slack thread, or message below. Every confirmed requirement
                  must trace back to an exact quote.
                </p>
              ) : null}
            </div>

            <div className="shrink-0">
              <ProjectTypeSelector
                value={projectType}
                onChange={onProjectTypeChange}
                disabled={isLoading}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="client-request-input"
                className="font-mono-meta text-xs font-medium tracking-wider text-[var(--ink-secondary)] uppercase"
              >
                Client request
              </label>
              <span
                className={cn(
                  'font-mono-meta text-xs',
                  isOverLimit
                    ? 'font-semibold text-[var(--status-danger-fg)]'
                    : 'text-[var(--ink-tertiary)]',
                )}
                aria-live="polite"
              >
                {charCount.toLocaleString()} / {DEFAULT_MAX_INPUT_CHARS.toLocaleString()}
              </span>
            </div>

            <Textarea
              id="client-request-input"
              value={text}
              maxLength={DEFAULT_MAX_INPUT_CHARS}
              disabled={isLoading}
              onChange={(event) => onTextChange(event.target.value)}
              aria-invalid={validationError ? 'true' : undefined}
              aria-describedby={validationError ? 'request-input-error' : 'request-privacy-note'}
              placeholder='Paste a client email, chat message, or rough brief — e.g. "We need a modern, simple website for our bakery quickly..."'
              className={cn(
                'resize-y text-[17px] leading-[1.65]',
                isCompact ? 'min-h-[88px] text-base' : 'min-h-[196px]',
              )}
            />

            {validationError ? (
              <p
                id="request-input-error"
                role="alert"
                className="flex items-center gap-2 text-sm font-medium text-[var(--status-danger-fg)]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{validationError}</span>
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <span className="font-mono-meta block text-[11px] tracking-wider text-[var(--ink-tertiary)] uppercase">
              Sample client requests
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {SAMPLE_SCENARIOS.map((scenario) => {
                const isSelected = text === scenario.text && projectType === scenario.projectType;
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    disabled={isLoading}
                    onClick={() => onLoadScenario(scenario)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border px-3 py-1.5 font-mono-meta text-xs transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:outline-none disabled:opacity-50',
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-tint)] font-medium text-[var(--accent-tint-foreground)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]',
                    )}
                  >
                    <span>{scenario.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-hairline)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p
            id="request-privacy-note"
            className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink-secondary)]"
          >
            <ShieldAlert
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-unclear-mark)]"
              aria-hidden="true"
            />
            <span>
              Processed in memory without persistence. Redact passwords, personal emails, or secrets
              before analysing.
            </span>
          </p>

          <div className="flex shrink-0 items-center gap-2.5 self-end sm:self-auto">
            {onRunDemo ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRunDemo}
                disabled={isLoading}
              >
                <span>Run Demo</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClear}
              disabled={isLoading || (!text && !validationError)}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </Button>
            <Button type="submit" disabled={isLoading} className="px-5">
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Analysing</span>
                </>
              ) : (
                <>
                  <span>Analyse</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
