export default function LeadCentreLoading() {
  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="centre" role="status" aria-label="Loading leads" aria-busy="true">
      <div className="animate-pulse space-y-2">
        <div className="h-6 w-40 rounded bg-slate-700" />
        <div className="h-4 w-2/3 rounded bg-slate-800" />
      </div>
      <div className="flex gap-2">
        {[1, 2, 3].map((item) => <div key={item} className="h-8 w-24 animate-pulse rounded-full bg-slate-800" />)}
      </div>
      <div className="space-y-3">
        {[1, 2, 3].map((item) => (
          <div key={item} className="h-52 animate-pulse rounded-xl border border-slate-700 bg-slate-900" />
        ))}
      </div>
      <span className="sr-only">Loading lead records…</span>
    </div>
  );
}
