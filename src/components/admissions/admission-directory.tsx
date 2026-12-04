import Link from "next/link";
import { Plus } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { getAdmissions, type AdmissionFilters } from "@/lib/admissions/server";
import { ADMISSION_STATUSES } from "@/lib/admissions/types";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function href(page: number, search: string, status: string) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/admissions?${query}` : "/admin/admissions";
}

export async function AdmissionDirectory({ searchParams }: { searchParams: SearchParams }) {
  const rawPage = Number.parseInt(first(searchParams.page), 10);
  const filters: AdmissionFilters = {
    search: first(searchParams.search).slice(0, 100),
    status: first(searchParams.status),
    page: Number.isFinite(rawPage) ? Math.max(1, Math.min(10000, rawPage)) : 1,
    pageSize: 20,
  };
  const result = await getAdmissions(filters);
  const count = result.ok ? result.count : 0;
  const pages = Math.max(1, Math.ceil(count / filters.pageSize));

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Admissions"
        title="Admission directory"
        description="Search and manage Admin-visible admission records."
        action={
          <Link href="/admin/admissions/new" className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white hover:bg-sky-900">
            <Plus aria-hidden="true" className="size-4" /> New admission
          </Link>
        }
      />
      <form method="get" className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_220px_auto]">
        <label className="text-xs font-semibold text-slate-600">
          Search
          <input name="search" type="search" defaultValue={filters.search} placeholder="Application number, student, email or program" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal text-slate-800" />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Status
          <select name="status" defaultValue={filters.status} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800">
            <option value="">All statuses</option>
            {ADMISSION_STATUSES.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <button type="submit" className="self-end rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Apply</button>
      </form>
      {!result.ok ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Admission records could not be loaded.</p>
      ) : result.rows.length === 0 ? (
        <EmptyState title={filters.search || filters.status ? "No matching admissions" : "No admissions yet"} description={filters.search || filters.status ? "Change or clear the filters." : "Create an admission record to begin."} />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Application</th><th className="px-5 py-3">Student</th><th className="px-5 py-3">Program</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Created</th><th className="px-5 py-3"></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.rows.map((admission) => (
                  <tr key={admission.id}>
                    <td className="px-5 py-4 font-semibold text-slate-800">{admission.application_number}</td>
                    <td className="px-5 py-4 text-slate-700">{admission.student_name}</td>
                    <td className="px-5 py-4 text-slate-600">{admission.program}</td>
                    <td className="px-5 py-4 capitalize text-slate-600">{admission.status.replaceAll("_", " ")}</td>
                    <td className="px-5 py-4 text-slate-600">{new Date(admission.created_at).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}</td>
                    <td className="px-5 py-4 text-right"><Link href={`/admin/admissions/${admission.id}`} className="font-bold text-sky-800 hover:text-sky-950">View</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">{count} records · Page {Math.min(filters.page, pages)} of {pages}</p>
            <div className="flex gap-2">
              <Link aria-disabled={filters.page <= 1} href={href(Math.max(1, filters.page - 1), filters.search, filters.status)} className={`rounded-lg border border-slate-200 px-3 py-2 text-xs ${filters.page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}>Previous</Link>
              <Link aria-disabled={filters.page >= pages} href={href(Math.min(pages, filters.page + 1), filters.search, filters.status)} className={`rounded-lg border border-slate-200 px-3 py-2 text-xs ${filters.page >= pages ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}>Next</Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
