import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  FileClock,
  ListTodo,
  UsersRound,
} from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "HR Dashboard | Global Guidance",
};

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

export default async function HrDashboardPage() {
  await requireRole("hr_manager");
  const supabase = await createClient();
  const today = colomboDate();
  const [
    staff,
    activeStaff,
    attendance,
    pendingLeave,
    dailyReports,
    openTasks,
    openEmployeeFollowups,
    leads,
    followups,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "staff"),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "staff")
      .eq("employment_status", "active"),
    supabase
      .from("attendance")
      .select("id", { count: "exact", head: true })
      .eq("work_date", today),
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_hr"),
    supabase
      .from("daily_work_reports")
      .select("id", { count: "exact", head: true })
      .eq("report_date", today),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["todo", "in_progress", "blocked"]),
    supabase
      .from("employee_followups")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "in_progress"]),
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase.from("lead_followups").select("id", { count: "exact", head: true }),
  ]);
  const errors = [
    staff.error,
    activeStaff.error,
    attendance.error,
    pendingLeave.error,
    dailyReports.error,
    openTasks.error,
    openEmployeeFollowups.error,
    leads.error,
    followups.error,
  ];

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="People operations"
        title="HR Manager Dashboard"
        description="Live team, attendance, leave, task, report, and lead information permitted to your HR role."
      />
      {errors.some(Boolean) ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Some HR dashboard data is unavailable. Metrics with failed queries are
          shown as unavailable instead of assuming a zero count.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          label="Staff members"
          value={staff.count ?? "—"}
          supportingText="Profiles with the staff role"
          icon={UsersRound}
          tone="blue"
        />
        <MetricCard
          label="Active Staff"
          value={activeStaff.error ? "—" : activeStaff.count ?? 0}
          supportingText="Active Staff profiles"
          icon={UsersRound}
          tone="navy"
        />
        <MetricCard
          label="Attendance today"
          value={attendance.error ? "—" : attendance.count ?? 0}
          supportingText="Visible attendance records for Colombo today"
          icon={CalendarCheck}
          tone="cyan"
        />
        <MetricCard
          label="Leave awaiting HR"
          value={pendingLeave.error ? "—" : pendingLeave.count ?? 0}
          supportingText="Requests with pending_hr status"
          icon={CalendarDays}
          tone="neutral"
        />
        <MetricCard
          label="Daily reports today"
          value={dailyReports.error ? "—" : dailyReports.count ?? 0}
          supportingText="Submitted reports for Colombo today"
          icon={FileClock}
          tone="blue"
        />
        <MetricCard
          label="Open tasks"
          value={openTasks.error ? "—" : openTasks.count ?? 0}
          supportingText="To do, in progress, or blocked"
          icon={ListTodo}
          tone="navy"
        />
        <MetricCard
          label="Employee follow-ups"
          value={
            openEmployeeFollowups.error ? "—" : openEmployeeFollowups.count ?? 0
          }
          supportingText="Open or in-progress records"
          icon={ClipboardList}
          tone="cyan"
        />
        <MetricCard
          label="Leads"
          value={leads.error ? "—" : leads.count ?? 0}
          supportingText="Visible to your HR role"
          icon={ClipboardList}
          tone="cyan"
        />
        <MetricCard
          label="Follow-up records"
          value={followups.error ? "—" : followups.count ?? 0}
          supportingText="Logged lead interactions"
          icon={ClipboardList}
          tone="navy"
        />
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-slate-900">HR workspace</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/hr/staff"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Manage staff
          </Link>
          <Link
            href="/hr/leads"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Monitor leads
          </Link>
          <Link
            href="/hr/follow-ups"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Follow-up history
          </Link>
          <Link
            href="/hr/attendance"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Attendance review
          </Link>
          <Link
            href="/hr/leave"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Leave review
          </Link>
          <Link
            href="/hr/daily-work-reports"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Daily work reports
          </Link>
        </div>
      </section>
      <p className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-950">
        Mock Interview and Language Training workflows are not enabled because
        the current database schema has no corresponding records or
        permissions. No placeholder metrics are shown.
      </p>
    </div>
  );
}
