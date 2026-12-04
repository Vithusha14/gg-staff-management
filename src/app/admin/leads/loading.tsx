export default function LeadManagementLoading() {
  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="management" role="status" aria-label="Loading lead management" aria-busy="true">
      <div className="animate-pulse space-y-2">
        <div className="h-7 w-48 rounded bg-slate-700" />
        <div className="h-4 w-64 rounded bg-slate-800" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-slate-900" />)}
      </div>
      <div className="h-80 animate-pulse rounded-xl border border-slate-700 bg-slate-900" />
      <span className="sr-only">Loading lead records…</span>
    </div>
  );
}
