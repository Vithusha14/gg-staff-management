/** Lightweight content skeleton shown instantly while a page streams in (sidebar/header stay visible). */
export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading page" className="space-y-5">
      <div className="animate-pulse space-y-2">
        <div className="h-3 w-24 rounded bg-[var(--bg-elevated)]" />
        <div className="h-7 w-56 rounded bg-[var(--bg-elevated)]" />
        <div className="h-4 w-80 max-w-full rounded bg-[var(--bg-elevated)]" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-24 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]"
          />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
