import { ArrowRight, Briefcase, Building2, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DemoPersona } from '@/lib/types';
import { DEMO_PERSONA_CATALOG } from '../../../rules/demoFixtures';

interface DemoShowcaseSectionProps {
  onLaunchDemo: (persona: DemoPersona) => void;
  launchingPersona: DemoPersona | null;
}

const PERSONA_ICONS: Record<DemoPersona, typeof Briefcase> = {
  freelancer: Briefcase,
  agency: Building2,
  client: UserCheck,
};

export function DemoShowcaseSection({ onLaunchDemo, launchingPersona }: DemoShowcaseSectionProps) {
  return (
    <section
      id="demo-section"
      aria-labelledby="demo-showcase-heading"
      className="no-print paper-sheet rounded-[4px] p-6 sm:p-8"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-mono-meta text-[11px] tracking-widest text-[var(--accent-primary)] uppercase">
            Public Demo Environment · No Sign-Up Required
          </p>
          <h2
            id="demo-showcase-heading"
            className="font-display mt-1 text-2xl font-medium tracking-tight text-[var(--ink-primary)] sm:text-3xl"
          >
            Explore Spastata by role
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--ink-secondary)]">
            Launch an isolated interactive session populated with fictional briefs, verifiable
            evidence quotes, contradictions, scope baselines, and client clarification workflows.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 self-start rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono-meta text-[11px] text-[var(--ink-secondary)]">
          <ShieldCheck
            className="h-3.5 w-3.5 text-[var(--status-confirmed-fg)]"
            aria-hidden="true"
          />
          <span>Fictional demonstration data · Isolated from production</span>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
        {DEMO_PERSONA_CATALOG.map((item) => {
          const Icon = PERSONA_ICONS[item.persona];
          const isLaunching = launchingPersona === item.persona;
          const isDisabled = launchingPersona !== null;

          return (
            <article
              key={item.persona}
              aria-labelledby={`demo-card-title-${item.persona}`}
              className="flex flex-col justify-between rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 transition-colors hover:border-[var(--ink-tertiary)]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-meta text-[10px] tracking-wider text-[var(--accent-primary)] uppercase">
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    <span>{item.badgeLabel}</span>
                  </span>
                  <span className="font-mono-meta text-[11px] text-[var(--ink-tertiary)]">
                    Demo Persona
                  </span>
                </div>

                <h3
                  id={`demo-card-title-${item.persona}`}
                  className="font-display mt-3 text-xl font-medium text-[var(--ink-primary)]"
                >
                  {item.cardTitle}
                </h3>

                <p className="mt-1 font-mono-meta text-xs text-[var(--ink-primary)]">
                  {item.displayName}{' '}
                  <span className="text-[var(--ink-tertiary)]">· {item.roleSubtitle}</span>
                </p>

                <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {item.audienceDescription}
                </p>

                <ul className="mt-4 space-y-2 border-t border-[var(--border-hairline)] pt-3.5 text-xs text-[var(--ink-secondary)]">
                  {item.highlights.map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)]"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 border-t border-[var(--border-hairline)] pt-4">
                <Button
                  type="button"
                  className="w-full justify-between"
                  variant={item.persona === 'agency' ? 'default' : 'outline'}
                  disabled={isDisabled}
                  onClick={() => onLaunchDemo(item.persona)}
                >
                  <span>{isLaunching ? 'Launching demo...' : item.ctaLabel}</span>
                  {isLaunching ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
