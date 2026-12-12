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
import { LeadForm } from "@/components/leads/lead-form";
import { LeadCentreCard } from "@/components/leads/lead-centre-card";
import {
  LeadCentreHeader,
  Pagination,
  SearchFilterBar,
  SourceTabs,
  StageFilterChips,
} from "@/components/leads/lead-centre-controls";
import {
  getLeads,
  getLeadCardData,
  getLeadFilterCounts,
  getLeadSources,
  getStaffAssignees,
  isLeadWorkflowReady,
} from "@/lib/leads/server";
import {
  getAssigneeName,
  getLeadStatusLabel,
  LEAD_STATUSES,
  type StaffAssignee,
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

function LeadCentreView({
  basePath,
  recordBasePath,
  role,
  currentParams,
  filters,
  page,
  pageSize,
  leadsResult,
  count,
  pageCount,
  assignees,
  assigneesFailed,
  sources,
  sourcesFailed,
  filterCounts,
  cardData,
}: {
  basePath: string;
  recordBasePath: string;
  role: AppRole;
  currentParams: Record<string, string>;
  filters: Parameters<typeof getLeads>[0];
  page: number;
  pageSize: number;
  leadsResult: Awaited<ReturnType<typeof getLeads>>;
  count: number;
  pageCount: number;
  assignees: StaffAssignee[];
  assigneesFailed: boolean;
  sources: string[];
  sourcesFailed: boolean;
  filterCounts: Awaited<ReturnType<typeof getLeadFilterCounts>> | null;
  cardData: Awaited<ReturnType<typeof getLeadCardData>> | { ok: false };
}) {
  const counts = filterCounts?.ok
    ? { total: filterCounts.total, ...filterCounts.statuses }
    : {};

  return (
    <div className="lead-workspace space-y-5" data-lead-workspace="centre">
      <LeadCentreHeader
        currentParams={currentParams}
        showAdminTools={role === "admin"}
        createLeadHref={role === "hr_manager" ? "/hr/leads/new" : undefined}
        createLeadForm={
          <LeadForm
            staff={assignees}
            staffLoadError={assigneesFailed}
            backHref={basePath}
          />
        }
        importForm={<LeadImportForm />}
      />
      {sourcesFailed ? (
        <p role="alert" className="text-sm font-medium text-amber-900">Some source filter options could not be loaded.</p>
      ) : null}
      <SourceTabs
        currentParams={currentParams}
        selected={filters.sourceGroup ?? ""}
        total={filterCounts?.ok ? filterCounts.total : count}
        counts={filterCounts?.ok ? filterCounts.sourceGroups : {}}
      />
      <StageFilterChips currentParams={currentParams} selected={filters.status} counts={counts} />
      <SearchFilterBar
        key={`${filters.search}:${filters.course ?? ""}`}
        currentParams={currentParams}
        search={filters.search}
        source={filters.source}
        assignedTo={filters.assignedTo}
        dateFrom={filters.dateFrom ?? ""}
        dateTo={filters.dateTo ?? ""}
        course={filters.course ?? ""}
        flaggedOnly={filters.flaggedOnly ?? false}
        sources={sources}
        staff={assignees}
      />
      {!leadsResult.ok ? (
        <p role="alert" className="rounded-xl border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          Leads could not be loaded. Confirm your access and that the required lead-workflow database migration has been applied.
        </p>
      ) : leadsResult.leads.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-5 py-12 text-center">
          <h2 className="text-base font-bold text-[var(--text-primary)]">No leads found</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Try a different search or clear the selected filters.</p>
          <Link href={basePath} className="lead-chip mt-4">Reset filter</Link>
        </div>
      ) : (
        <>
          {cardData.ok === false ? (
            <p role="alert" className="text-xs font-medium text-amber-900">Applications and follow-up details could not be loaded for these leads.</p>
          ) : null}
          <div className="space-y-3">
            {leadsResult.leads.map((lead) => (
              <LeadCentreCard
                key={lead.id}
                lead={lead}
                profileHref={`${recordBasePath}/${lead.id}`}
                applications={cardData.ok ? cardData.applications.filter((application) => application.lead_id === lead.id) : []}
                followups={cardData.ok ? cardData.followups.filter((followup) => followup.lead_id === lead.id) : []}
                staff={assignees}
              />
            ))}
          </div>
        </>
      )}
      <Pagination currentParams={currentParams} count={count} page={Math.min(page, pageCount)} pageCount={pageCount} pageSize={pageSize} />
      <p className="text-[11px] leading-5 text-slate-500">
        The current database does not store destination, education, temperature, AI score, tags, manual flags, or the extended admissions-stage list; payment/document records and lead deletion are also unsupported. The profile currently provides lead details, follow-up notes, and an activity timeline, so unavailable values and actions are not fabricated.
      </p>
    </div>
  );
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
  const isLeadCentre =
    basePath === "/admin/leads/centre" || basePath === "/hr/leads/centre";
  const rawPage = Number.parseInt(firstParam(searchParams.page), 10);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.min(10000, rawPage)) : 1;
  const requestedSize = Number.parseInt(firstParam(searchParams.page_size), 10);
  const allowedSizes = isLeadCentre ? [10, 25, 50, 100] : [10, 20, 50, 100];
  const pageSize = allowedSizes.includes(requestedSize) ? requestedSize : isLeadCentre ? 25 : 20;
  const sourceGroupParam = firstParam(searchParams.source_group);
  const filters = {
    search: firstParam(searchParams.search).slice(0, 100),
    status: firstParam(searchParams.status),
    source: firstParam(searchParams.source).slice(0, 100),
    assignedTo: unassignedOnly ? "unassigned" : firstParam(searchParams.assigned_to),
    sourceGroup: (sourceGroupParam === "organic" || sourceGroupParam === "inorganic"
      ? sourceGroupParam
      : "") as "" | "organic" | "inorganic",
    dateFrom: firstParam(searchParams.date_from),
    dateTo: firstParam(searchParams.date_to),
    flaggedOnly: firstParam(searchParams.flagged) === "1",
    course: firstParam(searchParams.course).slice(0, 100),
    sort: ["oldest", "name"].includes(firstParam(searchParams.sort))
      ? firstParam(searchParams.sort) as "oldest" | "name"
      : "newest" as const,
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
  const filterCounts = isLeadCentre && sourcesResult.ok
    ? await getLeadFilterCounts(sourcesResult.sources)
    : null;
  const count = leadsResult.ok ? leadsResult.count : 0;
  if (isLeadCentre) {
    const cardData = leadsResult.ok
      ? await getLeadCardData(leadsResult.leads.map((lead) => lead.id))
      : { ok: false as const };
    const currentParams: Record<string, string> = {};
    for (const [key, value] of Object.entries(searchParams)) {
      const normalized = firstParam(value);
      if (normalized) currentParams[key] = normalized;
    }
    return (
      <LeadCentreView
        basePath={basePath}
        recordBasePath={detailBasePath ?? basePath}
        role={role}
        currentParams={currentParams}
        filters={filters}
        page={page}
        pageSize={pageSize}
        leadsResult={leadsResult}
        count={count}
        pageCount={Math.max(1, Math.ceil(count / pageSize))}
        assignees={assigneesResult.ok ? assigneesResult.staff : []}
        assigneesFailed={!assigneesResult.ok}
        sources={sourcesResult.ok ? sourcesResult.sources : []}
        sourcesFailed={!sourcesResult.ok}
        filterCounts={filterCounts}
        cardData={cardData}
      />
    );
  }
  const pageCount = Math.max(1, Math.ceil(count / filters.pageSize));
  const viewTitle = unassignedOnly ? "Unassigned leads" : assignedOnly ? "Lead distribution" : role === "staff" ? "My leads" : "Lead centre";
  const createHref =
    role === "hr_manager" ? "/hr/leads/new" : "/admin/leads/new";
  const canManageLeads = role === "admin" || role === "hr_manager";
  const recordBasePath = detailBasePath ?? basePath;
  const chipHref = (values: { status?: string; source?: string }) => {
    const params = new URLSearchParams();
    const nextStatus = values.status ?? filters.status;
    const nextSource = values.source ?? filters.source;
    if (filters.search) params.set("search", filters.search);
    if (nextStatus) params.set("status", nextStatus);
    if (nextSource) params.set("source", nextSource);
    if (filters.assignedTo) params.set("assigned_to", filters.assignedTo);
    if (filters.sort !== "newest") params.set("sort", filters.sort);
    if (filters.pageSize !== 20) params.set("page_size", String(filters.pageSize));
    const query = params.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  return (
    <div className={`${isLeadCentre ? "lead-workspace" : ""} space-y-5`} data-lead-workspace={isLeadCentre ? "centre" : undefined}>
      {isLeadCentre ? (
        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div>
            <p className="text-sm font-bold text-[#91a7ff]">CRM · Student enquiries</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">Lead Centre</h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">Every enquiry with its recorded details and current status.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManageLeads ? (
              <>
                {role === "admin" ? (
                  <>
                    <Link
                      href={`/api/leads.csv?${new URLSearchParams({
                        search: filters.search,
                        status: filters.status,
                        source: filters.source,
                        assigned_to: filters.assignedTo,
                      }).toString()}`}
                      prefetch={false}
                      className="lead-chip"
                    >
                      <Download aria-hidden="true" className="size-4" />
                      Download CSV
                    </Link>
                    <details className="relative">
                      <summary className="lead-chip cursor-pointer list-none">Import Leads</summary>
                      <div className="absolute right-0 z-10 mt-2 w-[min(90vw,28rem)]">
                        <LeadImportForm />
                      </div>
                    </details>
                  </>
                ) : null}
                <Link href={createHref} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#6179ff] px-3 text-xs font-bold text-white hover:bg-[#5069ee]">
                  <Plus aria-hidden="true" className="size-4" /> Create Lead
                </Link>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <SectionHeading
          eyebrow={role === "staff" ? "Assigned to you" : "Student enquiries"}
          title={viewTitle}
          description={
            role === "staff"
              ? "View and work only with leads assigned to your staff account."
              : "Create, review, assign, and monitor student enquiries."
          }
          action={
            role !== "admin" ? undefined : (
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
      )}

      {assignedOnly ? (
        <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Manual assignment and reassignment only. Automatic distribution is unavailable and remains off because no distribution-rule settings exist in the database.
        </p>
      ) : null}
      {isLeadCentre ? (
        <div className="space-y-2">
          <nav aria-label="Filter leads by source" className="flex flex-wrap gap-2">
            <Link
              href={chipHref({ source: "" })}
              aria-current={!filters.source ? "true" : undefined}
              className="lead-chip"
            >
              All sources{filterCounts?.ok ? ` (${count})` : ""}
            </Link>
            {sourcesResult.sources.map((source) => (
              <Link
                key={source}
                href={chipHref({ source })}
                aria-current={filters.source === source ? "true" : undefined}
                className="lead-chip"
              >
                {source}{filterCounts?.ok ? ` (${filterCounts.sources[source] ?? 0})` : ""}
              </Link>
            ))}
          </nav>
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Filter by lead status</p>
            <nav aria-label="Filter leads by status" className="flex flex-wrap gap-2">
              <Link
                href={chipHref({ status: "" })}
                aria-current={!filters.status ? "true" : undefined}
                className="lead-chip"
              >
                All ({count})
              </Link>
              {LEAD_STATUSES.map((status) => (
                <Link
                  key={status}
                  href={chipHref({ status })}
                  aria-current={filters.status === status ? "true" : undefined}
                  className="lead-chip"
                >
                  {getLeadStatusLabel(status)} ({filterCounts?.ok ? filterCounts.statuses[status] ?? 0 : "-"})
                </Link>
              ))}
            </nav>
          </div>
        </div>
      ) : null}
      <form
        action={basePath}
        method="get"
        className={`grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60 sm:grid-cols-2 ${isLeadCentre ? "lead-surface lg:grid-cols-[minmax(15rem,1fr)_12rem_12rem_9rem_auto_auto]" : "lg:grid-cols-5"}`}
      >
        <label className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-[var(--text-secondary)]">
            Search leads
          </span>
          <input
            type="search"
            name="search"
            defaultValue={filters.search}
            placeholder="Name, email, phone, course or exact lead ID"
            className={isLeadCentre ? "lead-input" : "h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-950 dark:text-[var(--text-primary)] dark:focus:ring-sky-500/20"}
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-[var(--text-secondary)]">
            Status
          </span>
          <select
            name="status"
            defaultValue={filters.status}
            className={isLeadCentre ? "lead-input" : "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-950 dark:text-[var(--text-primary)] dark:focus:ring-sky-500/20"}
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
          <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-[var(--text-secondary)]">
            Lead source
          </span>
          <select
            name="source"
            defaultValue={filters.source}
            className={isLeadCentre ? "lead-input" : "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-950 dark:text-[var(--text-primary)] dark:focus:ring-sky-500/20"}
          >
            <option value="">All sources</option>
            {sourcesResult.sources.map((source) => <option key={source} value={source}>{source}</option>)}
          </select>
        </label>
        {canManageLeads && !unassignedOnly ? (
          <label>
            <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-[var(--text-secondary)]">
              Assignee
            </span>
            <select
              name="assigned_to"
              defaultValue={filters.assignedTo}
              className={isLeadCentre ? "lead-input" : "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-950 dark:text-[var(--text-primary)] dark:focus:ring-sky-500/20"}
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
          <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-[var(--text-secondary)]">Rows per page</span>
          <select name="page_size" defaultValue={pageSize} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-[var(--text-primary)]">
            {[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-[var(--text-secondary)]">Sort by</span>
          <select name="sort" defaultValue={filters.sort} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-[var(--text-primary)]">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A–Z</option>
          </select>
        </label>
        <button
          type="submit"
          className="h-10 self-end rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-[var(--text-primary)] dark:hover:bg-slate-800"
        >
          Apply filters
        </button>
        <Link
          href={basePath}
          className="inline-flex h-10 items-center justify-center self-end rounded-xl px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:text-[var(--text-secondary)] dark:hover:bg-slate-800"
        >
          Reset filters
        </Link>
      </form>
      {!isLeadCentre && role === "admin" ? <LeadImportForm /> : null}
      {sourcesResult.ok === false ? (
        <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Some source filter options could not be loaded.</p>
      ) : null}
      {role === "admin" && !isLeadCentre ? (
        <Link
          href={`/api/leads.csv?${new URLSearchParams({
            search: filters.search,
            status: filters.status,
            source: filters.source,
            assigned_to: filters.assignedTo,
          }).toString()}`}
          prefetch={false}
          className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950 dark:text-sky-300 dark:hover:text-sky-200"
        >
          <Download aria-hidden="true" className="size-4" />
          Download filtered CSV
        </Link>
      ) : null}

      {!leadsResult.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
        >
          Leads could not be loaded. Confirm your access and that the required
          lead-workflow database migration has been applied.
        </p>
      ) : leadsResult.leads.length === 0 ? (
        <EmptyState
          title={filters.search || filters.status || filters.source || filters.assignedTo ? "No matching leads" : "No leads to show"}
          description={
            role === "staff"
              ? "Assigned leads will appear here when an Admin assigns them to you."
              : filters.search || filters.status
                ? "Try changing or clearing the filters."
                : "Create a lead to start building the student enquiry pipeline."
          }
        />
      ) : isLeadCentre ? (
        <section className="lead-surface overflow-hidden rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Lead records</h2>
            <p className="text-xs text-[var(--text-muted)]">{count} {count === 1 ? "lead" : "leads"}</p>
          </div>
          <div className="grid gap-3 p-3 md:grid-cols-2 2xl:grid-cols-3">
            {leadsResult.leads.map((lead) => (
              <article key={lead.id} className="lead-card transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`${recordBasePath}/${lead.id}`} className="truncate text-base font-bold text-[#91a7ff] hover:text-white">
                      {lead.student_name}
                    </Link>
                    <p className="mt-1 font-mono text-[10px] text-slate-500" title={lead.id}>ID: {lead.id.slice(0, 8).toUpperCase()}</p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#344267] bg-[#19233a] px-2.5 py-1 text-[11px] font-semibold text-[#b8c5e0]">
                    {getLeadStatusLabel(lead.status)}
                  </span>
                </div>
                <div className="mt-4 grid gap-3 border-t border-slate-800 pt-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Contact</p>
                    {lead.student_phone ? <p className="mt-1 text-sm text-[#9bb0ff]">{lead.student_phone}</p> : null}
                    <p className="mt-1 break-all text-sm text-[var(--text-primary)]">{lead.student_email || "No email recorded"}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Course interest</p>
                    <p className="mt-1 text-sm text-[var(--text-primary)]">{lead.course_interest || "Not specified"}</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">Source: {lead.source || "Not recorded"}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs text-[var(--text-muted)]">
                  <span>Created {new Date(lead.created_at).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}</span>
                  <Link href={`${recordBasePath}/${lead.id}`} className="lead-chip">Open profile</Link>
                </div>
              </article>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-slate-800 px-5 py-3">
            <p className="text-xs text-[var(--text-muted)]">Page {Math.min(page, pageCount)} of {pageCount}</p>
            <div className="flex gap-2">
              <Link href={pageHref(basePath, { search: filters.search, status: filters.status, source: filters.source, sort: filters.sort, page_size: String(pageSize) }, Math.max(1, page - 1))} aria-disabled={page <= 1} className="lead-chip aria-disabled:pointer-events-none aria-disabled:opacity-40"><ChevronLeft aria-hidden="true" className="size-4" /><span className="sr-only">Previous page</span></Link>
              <Link href={pageHref(basePath, { search: filters.search, status: filters.status, source: filters.source, sort: filters.sort, page_size: String(pageSize) }, Math.min(pageCount, page + 1))} aria-disabled={page >= pageCount} className="lead-chip aria-disabled:pointer-events-none aria-disabled:opacity-40"><ChevronRight aria-hidden="true" className="size-4" /><span className="sr-only">Next page</span></Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-[var(--text-primary)]">Lead records</h2>
            <p className="text-xs text-slate-500 dark:text-[var(--text-muted)]">
              {count} {count === 1 ? "lead" : "leads"}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-[var(--text-muted)]">
                <tr>
                  <th className="px-5 py-3">Lead ID</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Course interest</th>
                  <th className="px-5 py-3">Source</th>
                  <th className="px-5 py-3">Status</th>
                  {role !== "staff" ? <th className="px-5 py-3">Assigned to</th> : null}
                  {assignedOnly ? <th className="px-5 py-3">Quick assignment</th> : null}
                  <th className="px-5 py-3">Created</th>
                  <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {leadsResult.leads.map((lead) => {
                  const person = assigneesResult.ok
                    ? assigneesResult.staff.find((candidate) => candidate.id === lead.assigned_to)
                    : null;
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="px-5 py-4 font-mono text-[10px] text-slate-500 dark:text-[var(--text-muted)]">
                        <span title={lead.id}>{lead.id.slice(0, 8).toUpperCase()}</span>
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{lead.student_name}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-[var(--text-muted)]">
                          {lead.student_email || lead.student_phone || "Contact details not provided"}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-[var(--text-primary)]">
                        {lead.course_interest || "Not specified"}
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-[var(--text-primary)]">
                        {lead.source || "Not specified"}
                      </td>
                      <td className="px-5 py-4">
                        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">
                          {getLeadStatusLabel(lead.status)}
                        </span>
                      </td>
                      {role !== "staff" ? (
                        <td className="px-5 py-4 text-slate-600 dark:text-[var(--text-primary)]">
                          {person ? getAssigneeName(person) : lead.assigned_to ? "Assigned staff member" : "Unassigned"}
                        </td>
                      ) : null}
                      {assignedOnly ? (
                        <td className="px-5 py-3">
                          {assigneesResult.ok ? (
                            <LeadAssignmentForm leadId={lead.id} assignedTo={lead.assigned_to} staff={assigneesResult.staff} />
                          ) : (
                            <span className="text-xs text-red-700 dark:text-red-300">Staff options unavailable</span>
                          )}
                        </td>
                      ) : null}
                      <td className="px-5 py-4 text-xs text-slate-500 dark:text-[var(--text-muted)]">
                        {new Date(lead.created_at).toLocaleDateString("en-LK", {
                          timeZone: "Asia/Colombo",
                        })}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          href={`${recordBasePath}/${lead.id}`}
                          className="text-xs font-bold text-sky-800 hover:text-sky-950 dark:text-sky-300 dark:hover:text-sky-200"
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
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-[var(--text-muted)]">
              Page {Math.min(page, pageCount)} of {pageCount}
            </p>
            <div className="flex gap-2">
              <Link
                href={pageHref(basePath, {
                  search: filters.search,
                  status: filters.status,
                  source: filters.source,
                  assigned_to: filters.assignedTo,
                  sort: filters.sort,
                  page_size: String(pageSize),
                }, Math.max(1, page - 1))}
                aria-disabled={page <= 1}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-[var(--text-primary)] ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50 dark:hover:bg-slate-800"}`}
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
                  sort: filters.sort,
                  page_size: String(pageSize),
                }, Math.min(pageCount, page + 1))}
                aria-disabled={page >= pageCount}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-[var(--text-primary)] ${page >= pageCount ? "pointer-events-none opacity-40" : "hover:bg-slate-50 dark:hover:bg-slate-800"}`}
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