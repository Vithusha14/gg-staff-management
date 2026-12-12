import { connection } from "next/server";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import type { AppRole } from "@/lib/auth/types";
import { LEAD_STATUSES } from "@/lib/leads/types";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getFilteredLeadRows, getLeadReportDepartments, parseLeadReportFilters } from "@/lib/reports/lead-report";

function colomboDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function titleCase(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export async function ReportsCenter({
  role,
  searchParams,
}: {
  role: Extract<AppRole, "admin" | "hr_manager">;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const resolvedParams = await searchParams;
  const isAdmin = role === "admin";
  const urlParams = new URLSearchParams();
  for (const [key, raw] of Object.entries(resolvedParams)) {
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value) urlParams.set(key, value);
  }
  const reportFilters = parseLeadReportFilters(urlParams);
  const exportParams = new URLSearchParams();
  if (reportFilters.from) exportParams.set("from", reportFilters.from);
  if (reportFilters.to) exportParams.set("to", reportFilters.to);
  if (reportFilters.status) exportParams.set("status", reportFilters.status);
  if (reportFilters.department) exportParams.set("department", reportFilters.department);
  const exportHref = exportParams.size
    ? `/api/reports/leads.csv?${exportParams.toString()}`
    : "/api/reports/leads.csv";
  const supabase = await createClient();
  let filteredLeads: Awaited<ReturnType<typeof getFilteredLeadRows>> | null = null;
  let departments: Awaited<ReturnType<typeof getLeadReportDepartments>> | null = null;
  if (isAdmin) {
    [filteredLeads, departments] = await Promise.all([
      getFilteredLeadRows(reportFilters, 100),
      getLeadReportDepartments(),
    ]);
  }
  const [
    staff,
    tasks,
    attendance,
    pendingLeave,
    dailyReports,
    tasksTodo,
    tasksProgress,
    tasksBlocked,
    tasksDone,
    hrOwnedTasks,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "staff")
      .eq("employment_status", "active"),
    supabase.from("tasks").select("id", { count: "exact", head: true }),
    supabase
      .from("attendance")
      .select("id", { count: "exact", head: true })
      .eq("work_date", colomboDate()),
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_hr"),
    supabase
      .from("daily_work_reports")
      .select("id", { count: "exact", head: true })
      .eq("report_date", colomboDate()),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("status", "todo"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("status", "blocked"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("status", "completed"),
    supabase
      .from("profiles")
      .select("id")
      .eq("role", "hr_manager")
      .eq("employment_status", "active"),
  ]);

  const hrIds = ((hrOwnedTasks.data ?? []) as { id: string }[]).map((p) => p.id);
  const [hrAssignedRes, hrCreatedRes, allTasksSample] = await Promise.all([
    hrIds.length
      ? supabase
          .from("tasks")
          .select("id, title, status, priority, assigned_to, due_at, created_at, progress_percent")
          .in("assigned_to", hrIds)
          .order("created_at", { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
    hrIds.length
      ? supabase
          .from("tasks")
          .select("id, title, status, priority, assigned_to, due_at, created_at, progress_percent")
          .in("created_by", hrIds)
          .order("created_at", { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
    supabase
      .from("tasks")
      .select("id, title, status, priority, assigned_to, due_at, created_at, progress_percent")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  const hrTaskMap = new Map<string, Record<string, unknown>>();
  for (const row of [...(hrAssignedRes.data ?? []), ...(hrCreatedRes.data ?? [])] as Record<
    string,
    unknown
  >[]) {
    hrTaskMap.set(String(row.id), row);
  }
  const hrTasksList = Array.from(hrTaskMap.values()).slice(0, 12);
  let leadMetrics: { label: string; value: number | null }[] = [];
  let statuses: { status: string; count: number }[] = [];
  let leadQueryFailed = false;
  if (isAdmin) {
    const [leads, assignedLeads, ...leadStatusResults] = await Promise.all([
      supabase.from("leads").select("id", { count: "exact", head: true }),
      supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .not("assigned_to", "is", null),
      ...LEAD_STATUSES.map((status) =>
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("status", status),
      ),
    ]);
    leadQueryFailed = [leads, assignedLeads, ...leadStatusResults]
      .some((result) => Boolean(result.error));
    leadMetrics = [
      { label: "Total Leads", value: leads.count },
      { label: "Assigned Leads", value: assignedLeads.count },
    ];
    statuses = LEAD_STATUSES.map((status, index) => ({
      status,
      count: leadStatusResults[index]?.count ?? 0,
    }));
  }
  const failed = [
    staff,
    tasks,
    attendance,
    pendingLeave,
    dailyReports,
    tasksTodo,
    tasksProgress,
    tasksBlocked,
    tasksDone,
  ].some((result) => Boolean(result.error));

  if (failed || leadQueryFailed) {
    console.error("Reports query failed.");
    return (
      <div className="space-y-6">
        <SectionHeading
          eyebrow="Reporting"
          title={role === "admin" ? "Reports & Analytics" : "HR Reports"}
          description="Live counts from records visible under your database role."
        />
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Reports could not be loaded. Refresh the page or contact an administrator.
        </p>
      </div>
    );
  }

  const metrics = [
    { label: "Active Staff", value: staff.count },
    { label: "Visible Tasks", value: tasks.count },
    { label: "Attendance Today", value: attendance.count },
    { label: "Pending HR Leave Reviews", value: pendingLeave.count },
    { label: "Work Reports Today", value: dailyReports.count },
    ...leadMetrics,
  ];
  const hasAnyData = metrics.some((metric) => (metric.value ?? 0) > 0);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Reporting"
        title={role === "admin" ? "Reports & Analytics" : "HR Reports"}
        description="Live, read-only totals from records visible under your database role. No completion or overdue fields are inferred."
      />
      {!hasAnyData ? (
        <EmptyState
          title="No reportable records yet"
          description="Live report totals will appear after records are created."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <article key={metric.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-500">{metric.label}</p>
              <p className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
                {metric.value ?? "-"}
              </p>
            </article>
          ))}
        </div>
      )}
      {isAdmin && filteredLeads && departments ? (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h3 className="font-bold text-slate-900">Filtered lead report</h3>
            <p className="mt-1 text-sm text-slate-500">Date range uses Asia/Colombo calendar days. Results follow your database role and RLS.</p>
          </div>
          <form method="get" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <label className="text-xs font-semibold text-slate-600">From
              <input name="from" type="date" defaultValue={reportFilters.from} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">To
              <input name="to" type="date" defaultValue={reportFilters.to} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">Lead status
              <select name="status" defaultValue={reportFilters.status} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal">
                <option value="">All statuses</option>
                {LEAD_STATUSES.map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">Staff department
              <select name="department" defaultValue={reportFilters.department} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal">
                <option value="">All departments</option>
                {departments.departments.map((department) => <option key={department} value={department}>{department}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <button type="submit" className="h-10 rounded-lg bg-sky-800 px-4 text-sm font-semibold text-white hover:bg-sky-900">Apply</button>
              <Link href={exportHref} prefetch={false} className="h-10 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Export CSV</Link>
            </div>
          </form>
          {!departments.ok ? <p role="alert" className="text-sm text-red-700">Department filters could not be loaded.</p> : null}
          {!filteredLeads.ok ? (
            <p role="alert" className="text-sm text-red-700">Filtered lead records could not be loaded.</p>
          ) : filteredLeads.rows.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">No leads match the selected filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr><th className="py-2 pr-4">Student</th><th className="py-2 pr-4">Course</th><th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Created</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLeads.rows.slice(0, 20).map((lead) => (
                    <tr key={lead.id}>
                      <td className="py-3 pr-4 font-medium text-slate-800">{lead.student_name}</td>
                      <td className="py-3 pr-4 text-slate-600">{lead.course_interest || "-"}</td>
                      <td className="py-3 pr-4 capitalize text-slate-600">{titleCase(lead.status)}</td>
                      <td className="py-3 pr-4 text-slate-600">{new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeZone: "Asia/Colombo" }).format(new Date(lead.created_at))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">Showing at most 20 of the first 100 filtered records. CSV export includes all matching records.</p>
            </div>
          )}
        </section>
      ) : null}
      {isAdmin ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-bold text-slate-900">Lead pipeline by database status</h3>
          <p className="mt-1 text-sm text-slate-500">Counts reflect the current status values stored in the database.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {statuses.map((item) => (
              <div key={item.status} className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-500">{titleCase(item.status)}</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{item.count}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <div>
          <h3 className="font-bold text-[var(--text-primary)]">Task report</h3>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live status totals for all visible tasks, plus HR-owned work.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "To Do", value: tasksTodo.count },
            { label: "In Progress", value: tasksProgress.count },
            { label: "Blocked", value: tasksBlocked.count },
            { label: "Completed", value: tasksDone.count },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4"
            >
              <p className="text-xs font-semibold text-[var(--text-muted)]">{item.label}</p>
              <p className="mt-1 text-2xl font-bold text-[var(--text-primary)]">{item.value ?? 0}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <h4 className="mb-2 text-sm font-bold text-[var(--text-primary)]">HR tasks</h4>
            {hrTasksList.length === 0 ? (
              <p className="rounded-xl bg-[var(--bg-elevated)] px-3 py-4 text-sm text-[var(--text-secondary)]">
                No HR-owned tasks yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {hrTasksList.map((t) => (
                  <li
                    key={String(t.id)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
                  >
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{String(t.title)}</p>
                    <p className="mt-0.5 text-[11px] font-medium capitalize text-[var(--text-secondary)]">
                      {String(t.status).replace(/_/g, " ")} · {String(t.priority)} ·{" "}
                      {Number(t.progress_percent ?? 0)}%
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="mb-2 text-sm font-bold text-[var(--text-primary)]">All tasks (recent)</h4>
            {(allTasksSample.data ?? []).length === 0 ? (
              <p className="rounded-xl bg-[var(--bg-elevated)] px-3 py-4 text-sm text-[var(--text-secondary)]">
                No tasks recorded yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {((allTasksSample.data ?? []) as Array<Record<string, unknown>>).slice(0, 12).map((t) => (
                  <li
                    key={String(t.id)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
                  >
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{String(t.title)}</p>
                    <p className="mt-0.5 text-[11px] font-medium capitalize text-[var(--text-secondary)]">
                      {String(t.status).replace(/_/g, " ")}
                      {t.due_at
                        ? ` · Due ${new Date(String(t.due_at)).toLocaleString("en-LK", {
                            timeZone: "Asia/Colombo",
                          })}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <Link
          href={role === "admin" ? "/admin/tasks" : "/hr/tasks"}
          className="inline-block text-sm font-semibold text-sky-700 hover:text-sky-800"
        >
          Open task monitoring →
        </Link>
      </section>
    </div>
  );
}
