
import Link from "next/link";
import {
  ArrowDownToLine,
  ClipboardList,
  FileSpreadsheet,
  Link2,
  Plus,
  Upload,
} from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { AdminLeadDeleteButton } from "@/components/leads/admin-lead-delete-button";
import { LeadImportForm } from "@/components/leads/lead-import-form";
import { getLeads } from "@/lib/leads/server";
import { getLeadStatusLabel, LEAD_STATUSES } from "@/lib/leads/types";
import { createClient } from "@/lib/supabase/server";

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function pageHref(
  search: string,
  status: string,
  pageSize: number,
  page: number,
) {
  const params = new URLSearchParams();

  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (pageSize !== 25) params.set("page_size", String(pageSize));
  if (page > 1) params.set("page", String(page));

  const query = params.toString();

  return query ? `/admin/leads?${query}` : "/admin/leads";
}

export async function LeadManagementPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const requestedStatus = firstParam(searchParams.status);

  const status = LEAD_STATUSES.includes(
    requestedStatus as (typeof LEAD_STATUSES)[number],
  )
    ? requestedStatus
    : "";

  const search = firstParam(searchParams.search).slice(0, 100);

  const requestedSize = Number.parseInt(
    firstParam(searchParams.page_size),
    10,
  );

  const pageSize = [10, 25, 50, 100].includes(requestedSize)
    ? requestedSize
    : 25;

  const requestedPage = Number.parseInt(firstParam(searchParams.page), 10);

  const page = Number.isFinite(requestedPage)
    ? Math.max(1, Math.min(10000, requestedPage))
    : 1;

  const supabase = await createClient();

  const [leadsResult, total, newLeads, inProgress] = await Promise.all([
    getLeads(
      {
        search,
        status,
        source: "",
        assignedTo: "",
        sort: "newest",
        page,
        pageSize,
      },
      "admin",
      "",
    ),

    supabase.from("leads").select("id", { count: "exact", head: true }),

    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "new"),

    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .in("status", ["contacted", "qualified"]),
  ]);

  const metricsFailed = [total, newLeads, inProgress].some((result) =>
    Boolean(result.error),
  );

  const count = leadsResult.ok ? leadsResult.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const leads = leadsResult.ok ? leadsResult.leads : [];

  const applicationNumbers = new Map<
    string,
    { number: string; id: string }
  >();

  if (leads.length) {
    const { data: applications, error } = await supabase
      .from("admissions")
      .select("id, lead_id, application_number")
      .in(
        "lead_id",
        leads.map((lead) => lead.id),
      )
      .order("created_at", { ascending: false });

    if (error) {
      console.error(
        "Lead overview applications query failed.",
        error.code ?? "unknown",
      );
    } else {
      for (const application of applications ?? []) {
        if (
          application.lead_id &&
          !applicationNumbers.has(application.lead_id)
        ) {
          applicationNumbers.set(application.lead_id, {
            number: application.application_number,
            id: application.id,
          });
        }
      }
    }
  }

  return (
    <div
      className="lead-workspace space-y-5"
      data-lead-workspace="management"
    >
      <header className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Lead Management
          </h2>

          <p className="mt-1 text-sm text-[var(--text-muted)]">
            All student enquiries &amp; prospects
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <form
            action="/admin/leads"
            method="get"
            className="flex flex-wrap gap-2"
          >
            <label>
              <span className="sr-only">Search leads</span>
              <input
                name="search"
                defaultValue={search}
                placeholder="Search leads..."
                className="lead-input min-w-48"
              />
            </label>

            <label>
              <span className="sr-only">Filter by lead status</span>
              <select
                name="status"
                defaultValue={status}
                className="lead-input min-w-36"
              >
                <option value="">All Status</option>

                {LEAD_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {getLeadStatusLabel(item)}
                  </option>
                ))}
              </select>
            </label>

            <button type="submit" className="lead-chip">
              Apply
            </button>
          </form>

          <Link
            href="/admin/leads/new"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#6179ff] px-3 text-xs font-bold text-white hover:bg-[#5069ee]"
          >
            <Plus aria-hidden="true" className="size-4" />
            Add Lead
          </Link>
        </div>
      </header>

      <section className="lead-surface flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 xl:flex-row xl:items-center">
        <p className="inline-flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Link2 aria-hidden="true" className="size-4 text-slate-500" />
          WorkTracker is not connected; this page is using the portal lead
          database.
        </p>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/api/leads.csv?${new URLSearchParams({
              search,
              status,
            }).toString()}`}
            prefetch={false}
            className="lead-chip"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
            CSV
          </Link>

          <UnavailableExport label="Excel" />
          <UnavailableExport label="PDF" />

          <Link href="/admin/leads/centre" className="lead-chip">
            <ClipboardList aria-hidden="true" className="size-4" />
            Full Tracker
          </Link>

          <details className="lead-modal relative">
            <summary className="lead-chip cursor-pointer list-none">
              <Upload aria-hidden="true" className="size-4" />
              Upload
            </summary>

            <div className="lead-modal-backdrop">
              <div className="w-full max-w-xl rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-2xl sm:p-6">
                <LeadImportForm />
              </div>
            </div>
          </details>

          <UnavailableExport label="Google Sheet" />
        </div>
      </section>

      {metricsFailed ? (
        <p
          role="alert"
          className="rounded-xl border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          Lead metrics could not be loaded. Confirm the database connection and
          access policies.
        </p>
      ) : (
        <section
          aria-label="Lead metrics"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
        >
          <Metric label="Total" value={total.count ?? 0} />
          <Metric label="New" value={newLeads.count ?? 0} />
          <Metric label="Hot" value="-" unavailable />
          <Metric label="In Progress" value={inProgress.count ?? 0} />
          <Metric label="Dropped" value="-" unavailable />
        </section>
      )}

      <section className="lead-surface overflow-hidden rounded-xl border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Student enquiries
            </h2>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {count} {count === 1 ? "lead" : "leads"}
            </p>
          </div>

          <form
            action="/admin/leads"
            method="get"
            className="flex items-center gap-2 text-xs text-[var(--text-muted)]"
          >
            <input type="hidden" name="search" value={search} />
            <input type="hidden" name="status" value={status} />

            <label>
              <span className="sr-only">Leads per page</span>

              <select
                name="page_size"
                defaultValue={pageSize}
                className="lead-input min-w-20 py-1"
              >
                {[10, 25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>

            <button type="submit" className="lead-chip">
              Apply
            </button>
          </form>
        </div>

        {!leadsResult.ok ? (
          <p role="alert" className="p-5 text-sm text-red-300">
            Leads could not be loaded. Confirm database readiness and
            permissions.
          </p>
        ) : leads.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No leads found"
              description="Try another search or clear the selected status filter."
            />

            <div className="mt-4 text-center">
              <Link href="/admin/leads" className="lead-chip">
                Reset filters
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="sticky top-0 z-[1] bg-[#0d1421] text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-4 py-3">GGID</th>
                  <th className="px-4 py-3">App ID</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">IELTS</th>
                  <th className="px-4 py-3">AI Score</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Flags</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Delete</span>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800">
                {leads.map((lead) => {
                  const application = applicationNumbers.get(lead.id);

                  return (
                    <tr key={lead.id} className="hover:bg-slate-800/60">
                      <td
                        className="px-4 py-3 font-mono text-[10px] text-[var(--text-muted)]"
                        title={lead.id}
                      >
                        {lead.id.slice(0, 8).toUpperCase()}
                      </td>

                      <td className="px-4 py-3 font-mono text-xs">
                        {application ? (
                          <Link
                            href={`/admin/admissions/${application.id}`}
                            className="text-orange-300 hover:underline"
                          >
                            {application.number}
                          </Link>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/leads/${lead.id}`}
                          className="font-semibold text-[var(--text-primary)] hover:text-indigo-300"
                        >
                          {lead.student_name}
                        </Link>
                      </td>

                      <td className="px-4 py-3 text-xs">
                        {lead.student_phone ? (
                          <a
                            href={`tel:${lead.student_phone}`}
                            className="text-[var(--text-secondary)] hover:underline"
                          >
                            {lead.student_phone}
                          </a>
                        ) : lead.student_email ? (
                          <a
                            href={`mailto:${lead.student_email}`}
                            className="text-[var(--text-secondary)] hover:underline"
                          >
                            {lead.student_email}
                          </a>
                        ) : (
                          <span className="font-semibold text-amber-900">No Contact</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {lead.course_interest || "-"}
                      </td>

                      <td className="px-4 py-3 text-[var(--text-muted)]">-</td>
                      <td className="px-4 py-3 text-[var(--text-muted)]">-</td>

                      <td className="px-4 py-3">
                        <span className="rounded-full border border-[#344267] bg-[#19233a] px-2.5 py-1 text-[11px] font-semibold text-[#c6d1e8]">
                          {getLeadStatusLabel(lead.status)}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        {!lead.student_phone && !lead.student_email ? (
                          <span className="lead-flag">No Contact</span>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <AdminLeadDeleteButton
                          leadId={lead.id}
                          leadName={lead.student_name}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-300/40 px-2 text-xs font-bold text-rose-300 hover:bg-rose-500/10"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {leadsResult.ok && count > 0 ? (
          <nav
            aria-label="Lead pages"
            className="flex items-center justify-end gap-3 border-t border-slate-800 px-5 py-3 text-xs"
          >
            <Link
              aria-disabled={page <= 1}
              href={pageHref(
                search,
                status,
                pageSize,
                Math.max(1, page - 1),
              )}
              className="lead-chip aria-disabled:pointer-events-none aria-disabled:opacity-40"
            >
              Previous
            </Link>

            <span className="text-[var(--text-muted)]">
              Page {Math.min(page, pageCount)} of {pageCount}
            </span>

            <Link
              aria-disabled={page >= pageCount}
              href={pageHref(
                search,
                status,
                pageSize,
                Math.min(pageCount, page + 1),
              )}
              className="lead-chip aria-disabled:pointer-events-none aria-disabled:opacity-40"
            >
              Next
            </Link>
          </nav>
        ) : null}
      </section>

      <p className="text-xs text-slate-500">
        Hot/Dropped metrics, IELTS, and AI score are not available in the
        current lead schema. The status currently stored for each enquiry is
        shown above.
      </p>
    </div>
  );
}

function Metric({
  label,
  value,
  unavailable = false,
}: {
  label: string;
  value: string | number;
  unavailable?: boolean;
}) {
  return (
    <article className="lead-surface relative overflow-hidden rounded-xl border border-slate-200 p-4 before:absolute before:left-0 before:right-0 before:top-0 before:h-[2px] before:bg-indigo-500">
      <p
        className={`text-3xl font-bold tracking-tight ${
          unavailable ? "text-slate-500" : "text-[var(--text-primary)]"
        }`}
      >
        {value}
      </p>

      <p className="mt-1 text-xs text-[var(--text-muted)]">{label}</p>

      {unavailable ? (
        <p className="mt-1 text-[10px] text-slate-500">Not in database</p>
      ) : null}
    </article>
  );
}

function UnavailableExport({ label }: { label: string }) {
  return (
    <button
      type="button"
      disabled
      title={`${label} integration is not configured`}
      className="inline-flex h-9 cursor-not-allowed items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-slate-500 opacity-70"
    >
      <FileSpreadsheet aria-hidden="true" className="size-4" />
      {label}
    </button>
  );
}
