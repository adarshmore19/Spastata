export function LoadingState() {
  return (
    <section
      role="status"
      aria-busy="true"
      aria-label="Analyzing project request"
      className="grid grid-cols-1 gap-6 lg:grid-cols-12"
    >
      <span className="sr-only">Analyzing project request, please wait...</span>
      <div className="paper-sheet space-y-4 rounded-[4px] p-6 lg:col-span-5">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <div className="h-4 w-40 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
          <div className="h-4 w-24 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
        </div>
        <div className="space-y-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
          <div className="h-4 w-full animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
          <div className="h-4 w-11/12 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
          <div className="h-4 w-4/5 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
          <div className="h-4 w-3/5 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
        </div>
      </div>

      <div className="paper-sheet space-y-4 rounded-[4px] p-6 lg:col-span-7">
        <div className="flex gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div className="h-7 w-20 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
          <div className="h-7 w-24 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
          <div className="h-7 w-20 animate-pulse rounded-[2px] bg-[var(--bg-subtle)]" />
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          <div className="h-24 w-full animate-pulse bg-[var(--bg-subtle)]/50 py-3" />
          <div className="h-24 w-full animate-pulse bg-[var(--bg-subtle)]/40 py-3" />
          <div className="h-24 w-full animate-pulse bg-[var(--bg-subtle)]/30 py-3" />
        </div>
      </div>
    </section>
  );
}
