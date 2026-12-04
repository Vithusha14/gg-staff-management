export default function LeadDistributionLoading() {
  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="distribution" role="status" aria-label="Loading lead distribution" aria-busy="true">
      <div className="animate-pulse space-y-2">
        <div className="h-7 w-56 rounded bg-slate-700" />
        <div className="h-4 w-80 max-w-full rounded bg-slate-800" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-slate-900" />)}
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-slate-700 bg-slate-900" />
      <div className="h-72 animate-pulse rounded-xl border border-slate-700 bg-slate-900" />
      <span className="sr-only">Loading distribution settings…</span>
    </div>
  );
}
