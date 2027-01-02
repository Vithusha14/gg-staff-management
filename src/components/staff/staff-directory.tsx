import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Mail,
  Phone,
  Plus,
  Table2,
  UserRound,
} from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { StaffAvatar } from "@/components/staff/staff-avatar";
import { StaffDeleteButton } from "@/components/staff/staff-delete-button";
import {
  HideWhenStaffDeleted,
  StaffDirectoryCount,
} from "@/components/staff/staff-deleted-presence";
import { getPositionLabel } from "@/lib/positions/catalog";
import { DAY_STATUS_STYLES, type DaySnapshot } from "@/lib/staff/day-status";
import {
  getStaffDepartments,
  getStaffList,
  getTodaySnapshots,
  type StaffListFilters,
} from "@/lib/staff/server";
import { getStaffFullName } from "@/lib/staff/types";

type SearchParams = Record<string, string | string[] | undefined>;
type View = "grid" | "table";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function buildHref(
  basePath: string,
  params: Record<string, string | number>,
  page: number,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== "") search.set(key, String(value));
  }
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

const statusStyles: Record<string, string> = {
  active: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300",
  on_leave: "bg-amber-500/15 text-amber-800 ring-amber-500/30 dark:text-amber-300",
  inactive: "bg-slate-500/15 text-slate-600 ring-slate-500/30 dark:text-slate-300",
  terminated: "bg-red-500/15 text-red-700 ring-red-500/30 dark:text-red-300",
};

function StatusPill({ status }: { status: string }) {
  const style =
    statusStyles[status] ?? "bg-sky-500/15 text-sky-800 ring-sky-500/30 dark:text-sky-300";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${style}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {status.replace("_", " ")}
    </span>
  );
}

function DayBadge({ snapshot }: { snapshot: DaySnapshot }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${DAY_STATUS_STYLES[snapshot.kind]}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {snapshot.label}
    </span>
  );
}

function Muted({ children }: { children: React.ReactNode }) {
  return <span className="text-slate-400">{children}</span>;
}

function SortLink({
  basePath,
  params,
  sort,
  activeSort,
  direction,
  children,
}: {
  basePath: string;
  params: Record<string, string | number>;
  sort: StaffListFilters["sort"];
  activeSort: StaffListFilters["sort"];
  direction: "asc" | "desc";
  children: React.ReactNode;
}) {
  const nextDirection = activeSort === sort && direction === "asc" ? "desc" : "asc";
  const Icon = activeSort === sort && direction === "desc" ? ArrowDown : ArrowUp;

  return (
    <Link
      href={buildHref(basePath, { ...params, sort, direction: nextDirection }, 1)}
      className="inline-flex items-center gap-1.5 hover:text-sky-800"
    >
      {children}
      <Icon aria-hidden="true" className="size-3.5" />
    </Link>
  );
}

export async function StaffDirectory({
  basePath,
  searchParams,
}: {
  basePath: string;
  searchParams: SearchParams;
}) {
  const rawPage = Number.parseInt(firstParam(searchParams.page), 10);
  const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
  const rawSort = firstParam(searchParams.sort);
  const sort: StaffListFilters["sort"] =
    rawSort === "work_email" ||
    rawSort === "department" ||
    rawSort === "created_at"
      ? rawSort
      : "last_name";
  const direction = firstParam(searchParams.direction) === "desc" ? "desc" : "asc";
  const view: View = firstParam(searchParams.view) === "table" ? "table" : "grid";

  const filters = {
    search: firstParam(searchParams.search).slice(0, 100),
    role: firstParam(searchParams.role),
    status: firstParam(searchParams.status),
    department: firstParam(searchParams.department).slice(0, 100),
    page,
    pageSize: 20,
    sort,
    direction,
  } satisfies StaffListFilters;
  const [result, departmentsResult] = await Promise.all([
    getStaffList(filters),
    getStaffDepartments(),
  ]);
  const snapshots = result.ok ? await getTodaySnapshots(result.rows) : {};
  const canDeleteStaff = basePath === "/admin/staff";
  const params = {
    search: filters.search,
    role: filters.role,
    status: filters.status,
    department: filters.department,
    sort,
    direction,
    view,
  };
  const count = result.ok ? result.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / filters.pageSize));
  const hasFilters = Boolean(
    filters.search || filters.role || filters.status || filters.department,
  );

  const inputCls =
    "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100";

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="People operations"
        title="Staff management"
        description="Review team profiles, employment details, and account status."
        action={
          basePath.startsWith("/hr/") ? undefined : (
            <Link
              href={`${basePath}/new`}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-sky-900"
            >
              <Plus aria-hidden="true" className="size-4" />
              Add staff
            </Link>
          )
        }
      />

      <form
        action={basePath}
        method="get"
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
      >
        {/* view, sort persist aagum filter apply pannaalum */}
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="direction" value={direction} />

        <label className="sm:col-span-2 lg:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Search team
          </span>
          <input
            type="search"
            name="search"
            defaultValue={filters.search}
            placeholder="Name, email, department or title"
            className={inputCls}
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Role
          </span>
          <select name="role" defaultValue={filters.role} className={inputCls}>
            <option value="">All roles</option>
            <option value="staff">Staff</option>
            <option value="hr_manager">HR Manager</option>
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Status
          </span>
          <select name="status" defaultValue={filters.status} className={inputCls}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="on_leave">On leave</option>
            <option value="inactive">Inactive</option>
            <option value="terminated">Terminated</option>
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Department
          </span>
          <select
            name="department"
            defaultValue={filters.department}
            className={inputCls}
          >
            <option value="">All departments</option>
            {departmentsResult.ok
              ? departmentsResult.departments.map((department) => (
                  <option key={department} value={department}>
                    {department}
                  </option>
                ))
              : null}
          </select>
        </label>

        <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-5">
          <button
            type="submit"
            className="h-10 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white transition hover:bg-sky-900"
          >
            Apply filters
          </button>
          {hasFilters ? (
            <Link
              href={buildHref(basePath, { view, sort, direction }, 1)}
              className="text-sm font-semibold text-sky-800 hover:text-sky-950"
            >
              Clear filters
            </Link>
          ) : null}
        </div>
      </form>

      {!departmentsResult.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Department filters could not be loaded. The staff results are still
          available.
        </p>
      ) : null}

      {!result.ok ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Staff profiles could not be loaded. Refresh the page or contact an
          administrator if this continues.
        </p>
      ) : result.rows.length === 0 ? (
        <EmptyState
          title={hasFilters ? "No matching staff" : "No staff profiles"}
          description={
            hasFilters
              ? "Try changing or clearing the filters."
              : "Staff profiles will appear here after team members have been invited."
          }
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Header: count + view toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Team directory</h2>
              <p className="text-xs text-slate-500">
                <StaffDirectoryCount count={count} />
              </p>
            </div>

            <div className="flex items-center gap-4">
              {view === "grid" ? (
                <div className="hidden items-center gap-3 text-xs font-semibold text-slate-500 sm:flex">
                  <span>Sort by</span>
                  <SortLink
                    basePath={basePath}
                    params={params}
                    sort="last_name"
                    activeSort={sort}
                    direction={direction}
                  >
                    Name
                  </SortLink>
                  <SortLink
                    basePath={basePath}
                    params={params}
                    sort="department"
                    activeSort={sort}
                    direction={direction}
                  >
                    Department
                  </SortLink>
                  <SortLink
                    basePath={basePath}
                    params={params}
                    sort="created_at"
                    activeSort={sort}
                    direction={direction}
                  >
                    Newest
                  </SortLink>
                </div>
              ) : null}

              <div
                role="group"
                aria-label="Switch view"
                className="flex rounded-xl border border-slate-200 p-1"
              >
                <Link
                  href={buildHref(basePath, { ...params, view: "grid" }, page)}
                  aria-current={view === "grid" ? "true" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    view === "grid"
                      ? "bg-sky-800 text-white"
                      : "text-slate-600 hover:text-sky-800"
                  }`}
                >
                  <LayoutGrid aria-hidden="true" className="size-3.5" />
                  Grid
                </Link>
                <Link
                  href={buildHref(basePath, { ...params, view: "table" }, page)}
                  aria-current={view === "table" ? "true" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    view === "table"
                      ? "bg-sky-800 text-white"
                      : "text-slate-600 hover:text-sky-800"
                  }`}
                >
                  <Table2 aria-hidden="true" className="size-3.5" />
                  List
                </Link>
              </div>
            </div>
          </div>

          {view === "grid" ? (
            <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
              {result.rows.map((person) => {
                const name = getStaffFullName(person);
                const positionLabel = person.position_code
                  ? getPositionLabel(person.position_code)
                  : null;
                const today = snapshots[person.id];
                return (
                  <HideWhenStaffDeleted key={person.id} staffId={person.id}>
                  <div
                    className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-400 hover:shadow-md"
                  >
                  <Link
                    href={`${basePath}/${person.id}`}
                    className="group flex flex-1 flex-col"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <StaffAvatar name={name} avatarPath={person.avatar_path} large />
                      {today ? <DayBadge snapshot={today} /> : <StatusPill status={person.employment_status} />}
                    </div>

                    <div className="mt-4 min-w-0">
                      <h3 className="truncate text-base font-bold text-[var(--text-primary)]">
                        {name}
                      </h3>
                      <p className="truncate text-sm text-[var(--text-secondary)]">
                        {positionLabel || person.job_title || <Muted>No title set</Muted>}
                      </p>
                      {today ? (
                        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                          {today.time ?? "-"}
                          {today.place ? ` · ${today.place}` : ""}
                        </p>
                      ) : null}
                    </div>

                    <ul className="mt-4 space-y-2.5 border-t border-[var(--border)] pt-4 text-sm">
                      <li className="flex items-center gap-2.5 min-w-0">
                        <UserRound className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden />
                        <span className="truncate text-[var(--text-secondary)]">
                          {person.role === "hr_manager" ? "HR Manager" : "Staff"}
                          {person.username ? (
                            <span className="font-mono text-xs"> · @{person.username}</span>
                          ) : null}
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5 min-w-0">
                        <Building2 className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden />
                        <span className="truncate text-[var(--text-secondary)]">
                          {person.department || "No department"}
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5 min-w-0">
                        <Briefcase className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden />
                        <span className="truncate text-[var(--text-secondary)]">
                          {positionLabel || "Position unassigned"}
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5 min-w-0">
                        <Mail className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden />
                        <span className="truncate text-[var(--text-secondary)]">
                          {person.work_email || "No work email"}
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5 min-w-0">
                        <Phone className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden />
                        <span className="truncate text-[var(--text-secondary)]">
                          {person.phone || "No phone"}
                        </span>
                      </li>
                    </ul>

                    <p className="mt-4 text-xs font-bold text-sky-700 group-hover:text-sky-500 dark:text-sky-300">
                      View profile →
                    </p>
                  </Link>
                  {canDeleteStaff ? (
                    <div className="mt-3 flex justify-end border-t border-[var(--border)] pt-3">
                      <StaffDeleteButton staffId={person.id} staffName={name} compact />
                    </div>
                  ) : null}
                  </div>
                  </HideWhenStaffDeleted>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">
                      <SortLink
                        basePath={basePath}
                        params={params}
                        sort="last_name"
                        activeSort={sort}
                        direction={direction}
                      >
                        Team member
                      </SortLink>
                    </th>
                    <th className="px-5 py-3">
                      <SortLink
                        basePath={basePath}
                        params={params}
                        sort="work_email"
                        activeSort={sort}
                        direction={direction}
                      >
                        Work email
                      </SortLink>
                    </th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">
                      <SortLink
                        basePath={basePath}
                        params={params}
                        sort="department"
                        activeSort={sort}
                        direction={direction}
                      >
                        Department
                      </SortLink>
                    </th>
                    <th className="px-5 py-3">Today</th>
                    <th className="px-5 py-3">Employment</th>
                    <th className="px-5 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.rows.map((person) => {
                    const name = getStaffFullName(person);
                    const today = snapshots[person.id];
                    const positionLabel = person.position_code
                      ? getPositionLabel(person.position_code)
                      : null;
                    return (
                      <HideWhenStaffDeleted key={person.id} staffId={person.id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <StaffAvatar name={name} avatarPath={person.avatar_path} />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">
                                {name}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                {positionLabel || person.job_title || "No title set"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-slate-600">
                          <div>{person.work_email || <Muted>-</Muted>}</div>
                          {person.username ? (
                            <div className="mt-0.5 font-mono text-xs text-slate-500">
                              {person.username}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-5 py-3">
                          <div className="space-y-1">
                            <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {person.role === "hr_manager" ? "HR Manager" : "Staff"}
                            </span>
                            {person.position_code ? (
                              <p className="text-xs text-slate-500">
                                {getPositionLabel(person.position_code)}
                              </p>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-slate-600">
                          {person.department || <Muted>-</Muted>}
                        </td>
                        <td className="px-5 py-3">
                          <div className="space-y-1">
                            {today ? <DayBadge snapshot={today} /> : <StatusPill status={person.employment_status} />}
                            <p className="text-xs text-slate-500">
                              {today?.time ?? "-"}
                              {today?.place ? ` · ${today.place}` : ""}
                            </p>
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <StatusPill status={person.employment_status} />
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-3">
                            <Link
                              href={`${basePath}/${person.id}`}
                              className="text-xs font-bold text-sky-800 hover:text-sky-950"
                            >
                              View profile
                            </Link>
                            {canDeleteStaff ? (
                              <StaffDeleteButton staffId={person.id} staffName={name} compact />
                            ) : null}
                          </div>
                        </td>
                      </tr>
                      </HideWhenStaffDeleted>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              Page {Math.min(page, pageCount)} of {pageCount}
            </p>
            <div className="flex gap-2">
              <Link
                href={buildHref(basePath, params, Math.max(1, page - 1))}
                aria-disabled={page <= 1}
                className={`flex size-9 items-center justify-center rounded-lg border border-slate-200 ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-50"}`}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                <span className="sr-only">Previous page</span>
              </Link>
              <Link
                href={buildHref(basePath, params, Math.min(pageCount, page + 1))}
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