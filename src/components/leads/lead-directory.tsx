import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
} from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { LeadAssignmentForm } from "@/components/leads/lead-assignment-form";
import { LeadImportForm } from "@/components/leads/lead-import-form";
import {
  getLeads,
  getLeadSources,
  getStaffAssignees,
  isLeadWorkflowReady,
} from "@/lib/leads/server";
import {
  getAssigneeName,
  getLeadStatusLabel,
  LEAD_STATUSES,
} from "@/lib/leads/types";
import type { AppRole } from "@/lib/auth/types";

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function pageHref(
  basePath: string,
  filters: Record<string, string>,
  page: number,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) search.set(key, value);
  }
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export async function LeadDirectory({
  basePath,
  role,
  userId,
  searchParams,
  assignedOnly = false,
  unassignedOnly = false,
  detailBasePath,
}: {
  basePath: string;
  role: AppRole;
  userId: string;
  searchParams: SearchParams;
  assignedOnly?: boolean;
  unassignedOnly?: boolean;
  detailBasePath?: string;
}) {
  const rawPage = Number.parseInt(firstParam(searchParams.page), 10);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.min(10000, rawPage)) : 1;
  const requestedSize = Number.parseInt(firstParam(searchParams.page_size), 10);
  const pageSize = [10, 20, 50, 100].includes(requestedSize) ? requestedSize : 20;
  const filters = {
    search: firstParam(searchParams.search).slice(0, 100),
    status: firstParam(searchParams.status),
    source: firstParam(searchParams.source).slice(0, 100),
    assignedTo: unassignedOnly ? "unassigned" : firstParam(searchParams.assigned_to),
    page,
    pageSize,
  };
  if (!(await isLeadWorkflowReady())) {
    return <LeadWorkflowUnavailable />;
  }
  const [leadsResult, assigneesResult, sourcesResult] = await Promise.all([
    getLeads(filters, role, userId),
    role === "staff"
      ? Promise.resolve({ ok: true as const, staff: [] })
      : getStaffAssignees(),
    getLeadSources(),
  ]);
  const count = leadsResult.ok ? leadsResult.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / filters.pageSize));
  const viewTitle = unassignedOnly ? "Unassigned leads" : assignedOnly ? "Lead distribution" : role === "staff" ? "My leads" : "Lead centre";
  const createHref = role === "admin" ? "/admin/leads/new" : "/hr/leads/new";
  const recordBasePath = detailBasePath ?? basePath;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow={role === "staff" ? "Assigned to you" : "Student enquiries"}
        title={viewTitle}
        description={
          role === "staff"
            ? "View and work only with leads assigned to your staff account."
            : "Create, review, assign, and monitor student enquiries."
        }
        action={
          role === "staff" ? undefined : (
            <Link
              href={createHref}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white shadow-sm hover:bg-sky-900"
            >
              <Plus aria-hidden="true" className="size-4" />
              Create lead
            </Link>
          )
        }
      />

      {assignedOnly ? (
        <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Manual assignment and reassignment only. Automatic distribution is unavailable and remains off because no distribution-rule settings exist in the database.
        </p>
      ) : null}
      <form
        action={basePath}
        method="get"
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
      >
        <label className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Search leads
          </span>
          <input
            type="search"
            name="search"
            defaultValue={filters.search}
            placeholder="Student name, email, phone or course"
            className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Status
          </span>
          <select
            name="status"
            defaultValue={filters.status}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          >
            <option value="">All statuses</option>
            {LEAD_STATUSES.map((status) => (
              <option key={status} value={status}>
                {getLeadStatusLabel(status)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Lead source
          </span>
          <select
            name="source"
            defaultValue={filters.source}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          >
            <option value="">All sources</option>
            {sourcesResult.sources.map((source) => <option key={source} value={source}>{source}</option>)}
          </select>
        </label>
        {role !== "staff" && !unassignedOnly ? (
          <label>
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">
              Assignee
            </span>
            <select
              name="assigned_to"
              defaultValue={filters.assignedTo}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
            >
              <option value="">All staff</option>
              <option value="unassigned">Unassigned</option>
              {assigneesResult.ok
                ? assigneesResult.staff.map((person) => (
                    <option key={person.id} value={person.id}>
                      {getAssigneeName(person)}
                    </option>
                  ))
                : null}
            </select>
          </label>
        ) : null}
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">Rows per page</span>
          <select name="page_size" defaultValue={pageSize} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
            {[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <button
          type="submit"
          className="h-10 self-end rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Apply filters
        </button>
      </form>
      {role !== "staff" ? <LeadImportForm /> : null}
      {sourcesResult.ok === false ? (
        <p role="alert" className="text-sm text-amber-800">Some source filter options could not be loaded.</p>
      ) : null}
      <Link
        href={`/api/leads.csv?${new URLSearchParams({
          search: filters.search,
          status: filters.status,
          source: filters.source,
          assigned_to: filters.assignedTo,
        }).toString()}`}
        prefetch={false}
        className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950"
      >
        <Download aria-hidden="true" className="size-4" />
        Download filtered CSV
      </Link>

      {!leadsResult.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Leads could not be loaded. Confirm your access and that the required
          lead-workflow database migration has been applied.
        </p>
      ) : leadsResult.leads.length === 0 ? (
        <EmptyState
          title={filters.search || filters.status ? "No matching leads" : "No leads to show"}
          description={
            role === "staff"
              ? "Assigned leads will appear here when HR assigns them to you."
              : filters.search || filters.status
                ? "Try changing or clearing the filters."
                : "Create a lead to start building the student enquiry pipeline."
          }
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900">Lead records</h2>
            <p className="text-xs text-slate-500">
              {count} {count === 1 ? "lead" : "leads"}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Course interest</th>
                  <th className="px-5 py-3">Status</th>
                  {role !== "staff" ? <th className="px-5 py-3">Assigned to</th> : null}
                  {assignedOnly ? <th className="px-5 py-3">Quick assignment</th> : null}
                  <th className="px-5 py-3">Created</th>
                  <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leadsResult.leads.map((lead) => {
                  const person = assigneesResult.ok
                    ? assigneesResult.staff.find((candidate) => candidate.id === lead.assigned_to)
                    : null;
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">{lead.student_name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {lead.student_email || lead.student_phone || "Contact details not provided"}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {lead.course_interest || "Not specified"}
                      </td>
                      <td className="px-5 py-4">
                        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">
                          {getLeadStatusLabel(lead.status)}
                        </span>
                      </td>
                      {role !== "staff" ? (
                        <td className="px-5 py-4 text-slate-600">
                          {person ? getAssigneeName(person) : lead.assigned_to ? "Assigned staff member" : "Unassigned"}
                        </td>
                      ) : null}
                      {assignedOnly ? (
                        <td className="px-5 py-3">
                          {assigneesResult.ok ? (
                            <LeadAssignmentForm leadId={lead.id} assignedTo={lead.assigned_to} staff={assigneesResult.staff} />
                          ) : (
                            <span className="text-xs text-red-700">Staff options unavailable</span>
                          )}
                        </td>
                      ) : null}
                      <td className="px-5 py-4 text-xs text-slate-500">
                        {new Date(lead.created_at).toLocaleDateString("en-LK", {
                          timeZone: "Asia/Colombo",
                        })}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          href={`${recordBasePath}/${lead.id}`}
                          className="text-xs font-bold text-sky-800 hover:text-sky-950"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              Page {Math.min(page, pageCount)} of {pageCount}
            </p>
            <div className="flex gap-2">
              <Link
                href={pageHref(basePath, {
                  search: filters.search,
                  status: filters.status,
                  source: filters.source,
                  assigned_to: filters.assignedTo,
                  page_size: String(pageSize),
                }, Math.max(1, page - 1))}
                aria-disabled={page <= 1}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                <span className="sr-only">Previous page</span>
              </Link>
              <Link
                href={pageHref(basePath, {
                  search: filters.search,
                  status: filters.status,
                  source: filters.source,
                  assigned_to: filters.assignedTo,
                  page_size: String(pageSize),
                }, Math.min(pageCount, page + 1))}
                aria-disabled={page >= pageCount}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 ${page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}
              >
                <ChevronRight aria-hidden="true" className="size-4" />
                <span className="sr-only">Next page</span>
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
