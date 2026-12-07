const PROTOCOL_ROWS = [
  {
    index: '01',
    label: 'Confirmed',
    toneClass:
      'border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]',
    markerClass: 'border-l-[var(--status-confirmed-mark)]',
    rule: 'Only explicit statements backed by an exact substring quote enter the brief.',
    specimen: '"5 pages, launch by 30 June" → Brief scope & timeline',
  },
  {
    index: '02',
    label: 'Unclear',
    toneClass:
      'border-[var(--status-unclear-border)] bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)]',
    markerClass: 'border-l-[var(--status-unclear-mark)]',
    rule: 'Subjective or elastic phrasing is flagged in context with the exact ambiguity explained.',
    specimen: '"modern, simple, quickly" → Needs concrete acceptance criteria',
  },
  {
    index: '03',
    label: 'Missing',
    toneClass:
      'border-[var(--status-missing-border)] bg-[var(--status-missing-bg)] text-[var(--status-missing-fg)]',
    markerClass: 'border-l-[var(--status-missing-mark)]',
    rule: 'Unsettled project decisions remain marked "To be confirmed" and become client questions.',
    specimen: 'Content supply & sign-off owner → Prioritized question list',
  },
] as const;

export function EmptyState() {
  return (
    <aside
      aria-label="How Spastata classifies requests"
      className="paper-sheet animate-enter-delayed flex h-full flex-col justify-between rounded-[4px] p-6 sm:p-8"
    >
      <div>
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="font-mono-meta text-[11px] tracking-widest text-[var(--accent-primary)] uppercase">
              Verification Protocol
            </p>
            <h2 className="font-display mt-1 text-2xl font-medium tracking-tight text-[var(--ink-primary)]">
              Zero invented scope
            </h2>
          </div>
          <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">3-tier audit</span>
        </div>

        <p className="mt-4 text-[15px] leading-relaxed text-[var(--ink-secondary)]">
          Instead of guessing missing details, Spastata audits the raw message line by line and
          separates verified facts from open risks.
        </p>

        <ol className="mt-6 divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
          {PROTOCOL_ROWS.map((row) => (
            <li key={row.index} className={`border-l-2 py-4 pl-4 ${row.markerClass}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-meta text-xs text-[var(--ink-tertiary)]">
                    {row.index}
                  </span>
                  <span
                    className={`inline-block rounded-[2px] border px-2 py-0.5 font-mono-meta text-[11px] font-medium uppercase ${row.toneClass}`}
                  >
                    {row.label}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[15px] leading-relaxed text-[var(--ink-primary)]">
                {row.rule}
              </p>
              <p className="font-mono-meta mt-2 text-xs text-[var(--ink-secondary)]">
                {row.specimen}
              </p>
            </li>
          ))}
        </ol>
      </div>

      <p className="mt-6 font-mono-meta text-xs text-[var(--ink-tertiary)]">
        Pick a sample request on the left or paste a client email to inspect the split workbench.
      </p>
    </aside>
  );
}
