import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import {
  getStaffDepartments,
  getStaffList,
  type StaffListFilters,
} from "@/lib/staff/server";
import { getStaffFullName } from "@/lib/staff/types";

type SearchParams = Record<string, string | string[] | undefined>;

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
  const params = {
    search: filters.search,
    role: filters.role,
    status: filters.status,
    department: filters.department,
    sort,
    direction,
  };
  const count = result.ok ? result.count : 0;
  const pageCount = Math.max(1, Math.ceil(count / filters.pageSize));

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="People operations"
        title="Staff management"
        description="Review team profiles, employment details, and account status."
        action={
          <Link
            href={`${basePath}/new`}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-sky-900"
          >
            <Plus aria-hidden="true" className="size-4" />
            Invite staff
          </Link>
        }
      />

      <form
        action={basePath}
        method="get"
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
      >
        <label className="sm:col-span-2 lg:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Search team
          </span>
          <input
            type="search"
            name="search"
            defaultValue={filters.search}
            placeholder="Name, email, department or title"
            className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Role
          </span>
          <select
            name="role"
            defaultValue={filters.role}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          >
            <option value="">All roles</option>
            <option value="staff">Staff</option>
            <option value="hr_manager">HR Manager</option>
          </select>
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
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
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
        <button
          type="submit"
          className="h-10 self-end rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Apply filters
        </button>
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
          title={filters.search || filters.role || filters.status ? "No matching staff" : "No staff profiles"}
          description={
            filters.search || filters.role || filters.status
              ? "Try changing or clearing the filters."
              : "Staff profiles will appear here after team members have been invited."
          }
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900">Team directory</h2>
            <p className="text-xs text-slate-500">
              {count} {count === 1 ? "person" : "people"}
            </p>
          </div>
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
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.rows.map((person) => (
                  <tr key={person.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-900">
                        {getStaffFullName(person)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {person.job_title || "Role title not set"}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {person.work_email || "Not provided"}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {person.role === "hr_manager" ? "HR Manager" : "Staff"}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {person.department || "Not assigned"}
                    </td>
                    <td className="px-5 py-4">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                        {person.employment_status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`${basePath}/${person.id}`}
                        className="text-xs font-bold text-sky-800 hover:text-sky-950"
                      >
                        View profile
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
