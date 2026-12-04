import Link from "next/link";
import { Plus } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { getCounsellingRecords } from "@/lib/counselling/server";

export async function CounsellingDirectory({ search }: { search: string }) {
  const result = await getCounsellingRecords(search);
  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Admin-only module"
        title="Counselling sessions"
        description="Schedule and review sessions linked to one lead or admission."
        action={
          <Link href="/admin/counselling/new" className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white hover:bg-sky-900">
            <Plus aria-hidden="true" className="size-4" /> New session
          </Link>
        }
      />
      <form method="get" className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row">
        <label className="flex-1 text-xs font-semibold text-slate-600">
          Search summary, outcome, and private notes
          <input name="search" type="search" maxLength={100} defaultValue={search} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal text-slate-800" />
        </label>
        <button type="submit" className="self-end rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Search</button>
      </form>
      {!result.ok ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Counselling sessions could not be loaded.</p>
      ) : result.rows.length === 0 ? (
        <EmptyState title={search ? "No matching sessions" : "No counselling sessions"} description={search ? "Try a different search." : "Create a session to record counselling activity."} />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Session</th><th className="px-5 py-3">Related record</th><th className="px-5 py-3">Summary</th><th className="px-5 py-3">Duration</th><th className="px-5 py-3"></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.rows.map((record) => (
                  <tr key={record.id}>
                    <td className="px-5 py-4 text-slate-700">{new Date(record.session_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}</td>
                    <td className="px-5 py-4 text-slate-600">{record.lead_id ? `Lead ${record.lead_id.slice(0, 8)}` : `Admission ${record.admission_id?.slice(0, 8)}`}</td>
                    <td className="max-w-md px-5 py-4 text-slate-600">{record.summary.slice(0, 120)}{record.summary.length > 120 ? "…" : ""}</td>
                    <td className="px-5 py-4 text-slate-600">{record.duration_minutes ? `${record.duration_minutes} min` : "Not recorded"}</td>
                    <td className="px-5 py-4 text-right"><Link href={`/admin/counselling/${record.id}`} className="font-bold text-sky-800 hover:text-sky-950">View</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Showing {result.rows.length} of {result.count} sessions (newest first; maximum 100).</p>
        </section>
      )}
    </div>
  );
}
