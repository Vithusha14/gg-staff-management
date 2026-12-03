import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import type { AppRole } from "@/lib/auth/types";
import { LEAD_STATUSES } from "@/lib/leads/types";
import { createClient } from "@/lib/supabase/server";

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

export async function ReportsCenter({ role }: { role: Extract<AppRole, "admin" | "hr_manager"> }) {
  const supabase = await createClient();
  const [
    staff,
    leads,
    assignedLeads,
    tasks,
    attendance,
    pendingLeave,
    dailyReports,
    ...leadStatusResults
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "staff")
      .eq("employment_status", "active"),
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .not("assigned_to", "is", null),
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
    ...LEAD_STATUSES.map((status) =>
      supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("status", status),
    ),
  ]);
  const results = [
    staff,
    leads,
    assignedLeads,
    tasks,
    attendance,
    pendingLeave,
    dailyReports,
    ...leadStatusResults,
  ];
  const failed = results.find((result) => result.error);

  if (failed?.error) {
    console.error("Reports query failed.", failed.error.code ?? "unknown");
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
    { label: "Total Leads", value: leads.count },
    { label: "Assigned Leads", value: assignedLeads.count },
    { label: "Visible Tasks", value: tasks.count },
    { label: "Attendance Today", value: attendance.count },
    { label: "Pending HR Leave Reviews", value: pendingLeave.count },
    { label: "Work Reports Today", value: dailyReports.count },
  ];
  const statuses = LEAD_STATUSES.map((status, index) => ({
    status,
    count: leadStatusResults[index]?.count ?? 0,
  }));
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
                {metric.value ?? "—"}
              </p>
            </article>
          ))}
        </div>
      )}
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
    </div>
  );
}
