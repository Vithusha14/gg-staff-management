import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  FileClock,
  Flag,
  KeyRound,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import {
  BarChartCard,
  DonutChartCard,
  SplitMeterCard,
} from "@/components/dashboard/admin-overview-charts";
import { AdminDashboardAgenda } from "@/components/planner/admin-dashboard-agenda";
import { colomboDate } from "@/lib/attendance/today";
import { requireRole } from "@/lib/auth/server";
import { PIPELINE_STAGES } from "@/lib/leads/pipeline-stages";
import { getLeadStatusLabel, LEAD_STATUSES } from "@/lib/leads/types";
import { listUpcomingAdminCalendarItems } from "@/lib/planner/admin-calendar";
import { POSITION_CATALOG } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Admin Dashboard | Global Guidance",
};

type StageRow = { pipeline_stage: string | null; status: string | null };
type TaskRow = { status: string | null };
type LeaveRow = { status: string | null };
type AttendanceRow = { user_id: string; check_in_at: string | null };

const TASK_LABELS: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  blocked: "Blocked",
  completed: "Completed",
  cancelled: "Cancelled",
};

function countBy(values: Array<string | null | undefined>, keys: readonly string[]) {
  const counts = new Map(keys.map((key) => [key, 0]));
  for (const value of values) {
    const key = value && counts.has(value) ? value : null;
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function KpiCard({
  label,
  value,
  hint,
  href,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint: string;
  href: string;
  icon: LucideIcon;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-3 shadow-sm transition hover:border-[var(--accent)]"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</p>
        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--accent)]">
          <Icon className="size-3.5" aria-hidden />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-[var(--text-primary)]">{value}</p>
      <p className="mt-0.5 text-[11px] leading-4 text-[var(--text-muted)]">{hint}</p>
    </Link>
  );
}

function ActionCard({
  label,
  value,
  hint,
  href,
  tone,
}: {
  label: string;
  value: string | number;
  hint: string;
  href: string;
  tone: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 shadow-sm transition hover:border-[var(--accent)]"
    >
      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{hint}</p>
    </Link>
  );
}

export default async function AdminDashboardPage() {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const today = colomboDate();
  const [
    people,
    leads,
    tasks,
    leave,
    pettyCash,
    redFlags,
    leadRows,
    taskRows,
    leaveRows,
    commissionRows,
    revenueRows,
    ceoApprovals,
    uniCount,
    applicationCount,
    positionRows,
    eodMissing,
    attendanceToday,
    agenda,
  ] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).neq("role", "admin"),
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["todo", "in_progress", "blocked"]),
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending_hr", "pending_admin"]),
    supabase.from("petty_cash").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("is_flagged", true),
    supabase.from("leads").select("pipeline_stage, status"),
    supabase.from("tasks").select("status"),
    supabase.from("leave_requests").select("status"),
    supabase.from("commission_entries").select("expected_amount, received_amount"),
    supabase.from("finance_revenue_entries").select("amount"),
    supabase.from("ceo_approval_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("universities").select("id", { count: "exact", head: true }),
    supabase.from("student_applications").select("id", { count: "exact", head: true }),
    supabase
      .from("profiles")
      .select("id, role, position_code")
      .in("role", ["admin", "hr_manager", "staff"])
      .eq("employment_status", "active"),
    supabase.from("daily_work_reports").select("employee_id").eq("report_date", today),
    supabase.from("staff_daily_attendance").select("user_id, check_in_at").eq("work_date", today),
    listUpcomingAdminCalendarItems({ ownerId: admin.id, fromDate: today, limit: 8 }),
  ]);

  const positionCounts = new Map<string, number>();
  let unassignedPositions = 0;
  for (const row of positionRows.data ?? []) {
    const code = row.position_code ? String(row.position_code) : "";
    if (!code) unassignedPositions += 1;
    else positionCounts.set(code, (positionCounts.get(code) ?? 0) + 1);
  }

  const activeStaff = (positionRows.data ?? []).filter((row) => row.role !== "admin");
  const eodSubmittedToday = new Set((eodMissing.data ?? []).map((row) => String(row.employee_id)));
  const eodOutstanding = eodMissing.error
    ? null
    : activeStaff.filter((row) => !eodSubmittedToday.has(String(row.id))).length;
  const checkedInToday = attendanceToday.error
    ? null
    : new Set(
        ((attendanceToday.data ?? []) as AttendanceRow[])
          .filter((row) => row.check_in_at)
          .map((row) => String(row.user_id)),
      ).size;

  const commissionExpected = (commissionRows.data ?? []).reduce(
    (sum, row) => sum + Number(row.expected_amount ?? 0),
    0,
  );
  const commissionReceived = (commissionRows.data ?? []).reduce(
    (sum, row) => sum + Number(row.received_amount ?? 0),
    0,
  );
  const revenueTotal = (revenueRows.data ?? []).reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
  const financeReady = !commissionRows.error && !revenueRows.error;

  const failures = [people.error, leads.error, tasks.error, leave.error].some(Boolean);

  const leadStatusCounts = countBy(
    ((leadRows.data ?? []) as StageRow[]).map((row) => row.status),
    LEAD_STATUSES,
  );
  const stageCounts = new Map<string, number>();
  for (const row of (leadRows.data ?? []) as StageRow[]) {
    const key = row.pipeline_stage?.trim() || "unspecified";
    stageCounts.set(key, (stageCounts.get(key) ?? 0) + 1);
  }
  const taskStatusCounts = countBy(
    ((taskRows.data ?? []) as TaskRow[]).map((row) => row.status),
    ["todo", "in_progress", "blocked", "completed", "cancelled"],
  );
  const leaveStatusCounts = countBy(
    ((leaveRows.data ?? []) as LeaveRow[]).map((row) => row.status),
    ["pending_hr", "pending_admin", "approved", "rejected", "cancelled"],
  );

  const pipelineChart = [
    ...PIPELINE_STAGES.map((stage) => ({
      label: stage.label,
      value: stageCounts.get(stage.value) ?? 0,
    })),
    ...(stageCounts.get("unspecified")
      ? [{ label: "Unspecified", value: stageCounts.get("unspecified") ?? 0 }]
      : []),
  ];
  const leadStatusChart = LEAD_STATUSES.map((status) => ({
    label: getLeadStatusLabel(status),
    value: leadStatusCounts.get(status) ?? 0,
  }));
  const taskChart = ["todo", "in_progress", "blocked", "completed"].map((status) => ({
    label: TASK_LABELS[status],
    value: taskStatusCounts.get(status) ?? 0,
  }));
  const teamChart = POSITION_CATALOG.filter((position) => (positionCounts.get(position.code) ?? 0) > 0).map(
    (position) => ({
      label: position.name,
      value: positionCounts.get(position.code) ?? 0,
    }),
  );
  if (unassignedPositions > 0) {
    teamChart.push({ label: "No position", value: unassignedPositions });
  }

  const todayLabel = new Intl.DateTimeFormat("en-LK", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(new Date());

  const attentionTotal =
    (leave.count ?? 0) + (pettyCash.count ?? 0) + (redFlags.count ?? 0) + (ceoApprovals.count ?? 0);

  return (
    <div className="space-y-3">
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
        <div className="bg-[linear-gradient(135deg,#0b1830_0%,#123056_55%,#0e7490_100%)] px-4 py-4 text-white sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-200">Admin overview</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">Good day, {admin.fullName}</h1>
            </div>
            <div className="flex flex-wrap gap-2">
              <p className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold">{todayLabel}</p>
              <p className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold">
                {attentionTotal} items need review
              </p>
            </div>
          </div>
        </div>
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Calendar", href: "/admin/planner", icon: CalendarClock, hint: "Your dated work" },
            { label: "Review leave", href: "/admin/leave", icon: CheckSquare, hint: `${leave.count ?? 0} pending` },
            { label: "Lead centre", href: "/admin/leads", icon: ClipboardList, hint: `${leads.count ?? 0} records` },
            { label: "Password requests", href: "/admin/staff/password-requests", icon: KeyRound, hint: "Account access" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 hover:border-[var(--accent)]"
            >
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[var(--bg-card)] text-[var(--accent)]">
                <item.icon className="size-3.5" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-semibold text-[var(--text-primary)]">{item.label}</span>
                <span className="block text-[11px] text-[var(--text-muted)]">{item.hint}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)]">
        <AdminDashboardAgenda
          today={today}
          items={agenda.ok ? agenda.items : []}
          missingTable={!agenda.ok && agenda.missingTable}
        />
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Needs review</p>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Action queue</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <ActionCard label="Leave" value={leave.error ? "-" : (leave.count ?? 0)} hint="HR or Admin" href="/admin/leave" tone="text-amber-400" />
            <ActionCard label="Petty cash" value={pettyCash.error ? "-" : (pettyCash.count ?? 0)} hint="Expenses" href="/admin/petty-cash" tone="text-emerald-400" />
            <ActionCard label="Red flags" value={redFlags.error ? "-" : (redFlags.count ?? 0)} hint="Lead risks" href="/admin/leads/red-flags" tone="text-rose-400" />
            <ActionCard label="CEO approvals" value={ceoApprovals.error ? "-" : (ceoApprovals.count ?? 0)} hint="Finance" href="/admin/finance/approvals" tone="text-sky-400" />
          </div>
        </section>
      </div>

      {failures ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          One or more dashboard metrics could not be loaded. Refresh the page or review the database policies.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <KpiCard label="Team" value={people.count ?? 0} hint="Non-admin profiles" href="/admin/staff" icon={UsersRound} />
          <KpiCard label="Leads" value={leads.count ?? 0} hint="All lead records" href="/admin/leads" icon={ClipboardList} />
          <KpiCard label="Open tasks" value={tasks.count ?? 0} hint="Staff board still open" href="/admin/tasks" icon={FileClock} />
          <KpiCard label="Leave" value={leave.count ?? 0} hint="Waiting for a decision" href="/admin/leave" icon={Wallet} />
          <KpiCard
            label="Checked in"
            value={checkedInToday ?? "-"}
            hint="Staff attendance today"
            href="/admin/attendance"
            icon={CheckSquare}
          />
          <KpiCard
            label="Applications"
            value={applicationCount.error ? "-" : (applicationCount.count ?? 0)}
            hint="Student applications"
            href="/admin/student-applications"
            icon={Flag}
          />
        </div>
      )}

      <div className="grid gap-3 xl:grid-cols-3">
        <DonutChartCard
          title="Lead status"
          description="Where current enquiries sit."
          rows={leadStatusChart}
          empty="No leads yet. New enquiries will fill this chart."
        />
        <BarChartCard
          title="Pipeline stages"
          description="Student journey from enquiry to enrolment."
          rows={pipelineChart}
          empty="No pipeline records yet."
        />
        <BarChartCard
          title="Staff tasks"
          description="Workload on the staff task board."
          rows={taskChart}
          empty="No staff tasks yet."
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <BarChartCard
          title="Team by position"
          description="Active people in each official role."
          rows={teamChart}
          empty="No active positions assigned yet."
        />
        <SplitMeterCard
          title="Today’s staff day"
          description="Check-in versus still missing today."
          leftLabel="Checked in"
          leftValue={checkedInToday ?? 0}
          rightLabel="Not checked in"
          rightValue={Math.max(0, activeStaff.length - (checkedInToday ?? 0))}
        />
        <SplitMeterCard
          title="EOD reports"
          description="Who already filed today’s daily report."
          leftLabel="Submitted"
          leftValue={eodOutstanding === null ? 0 : Math.max(0, activeStaff.length - eodOutstanding)}
          rightLabel="Outstanding"
          rightValue={eodOutstanding ?? 0}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Leave mix</h3>
              <p className="mt-1 text-xs text-[var(--text-muted)]">Pending and decided requests.</p>
            </div>
            <Link href="/admin/leave" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Open leave
            </Link>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {[
              ["Pending HR", leaveStatusCounts.get("pending_hr") ?? 0],
              ["Pending Admin", leaveStatusCounts.get("pending_admin") ?? 0],
              ["Approved", leaveStatusCounts.get("approved") ?? 0],
              ["Rejected", leaveStatusCounts.get("rejected") ?? 0],
            ].map(([label, value]) => (
              <li key={String(label)} className="flex items-center justify-between rounded-xl bg-[var(--bg-elevated)] px-3 py-2 text-sm">
                <span className="text-[var(--text-secondary)]">{label}</span>
                <span className="font-bold tabular-nums text-[var(--text-primary)]">{leaveRows.error ? "-" : value}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Finance snapshot</h3>
              <p className="mt-1 text-xs text-[var(--text-muted)]">Commission and logged revenue.</p>
            </div>
            <Link href="/admin/finance" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              Open finance
            </Link>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl bg-[var(--bg-elevated)] px-3 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Received</p>
              <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                {financeReady ? `LKR ${commissionReceived.toLocaleString("en-LK")}` : "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] px-3 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Expected</p>
              <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                {financeReady ? `LKR ${commissionExpected.toLocaleString("en-LK")}` : "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] px-3 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Revenue</p>
              <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                {financeReady ? `LKR ${revenueTotal.toLocaleString("en-LK")}` : "-"}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Universities in catalogue: {uniCount.error ? "-" : (uniCount.count ?? 0)}
          </p>
          {!financeReady ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-950">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>Finance widgets need the universities, courses, applications, and finance SQL.</p>
            </div>
          ) : null}
        </section>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">Go to</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ["Staff", "/admin/staff"],
            ["Positions", "/admin/positions"],
            ["Applications", "/admin/student-applications"],
            ["Reports", "/admin/reports"],
            ["Follow-up", "/admin/staff/follow-up"],
            ["Day activity", "/admin/staff/dashboard"],
            ["Audit", "/admin/hr/activity"],
            ["Payroll", "/admin/finance/payroll"],
            ["Commission", "/admin/finance/commission"],
            ["Calendar", "/admin/planner"],
            ["Course Finder", "/admin/course-finder"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
