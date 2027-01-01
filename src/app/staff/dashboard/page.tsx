// src/app/staff/dashboard/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isPositionCode } from "@/lib/positions/catalog";
import { canCreateLead, getHomePath, usesExistingStaffPortal } from "@/lib/positions/paths";
import { getFocusAreasFor, positionUsesLeads } from "@/lib/staff-daily/types";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  ListTodo,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
} from "lucide-react";
import { AttendanceCenter } from "@/components/attendance/attendance-center";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireEmployee } from "@/lib/auth/server";
import { listUpcomingEvents } from "@/lib/events/queries";
import { createClient } from "@/lib/supabase/server";
import { loadVisibleTasks } from "@/lib/tasks/visible-tasks";
import { DailyPlanner } from "./daily-planner";
import {
  TIMEZONE,
  isDoneStatus,
  leadName,
  leadStage,
  type AttendanceRow,
  type StudentOption,
  type TaskRow,
} from "./daily-config";

export const instant = false;

export const metadata: Metadata = {
  title: "Staff Dashboard | Global Guidance",
};

const TABS = ["checkin", "tasks", "report", "history"] as const;

function greeting(hour: number) {
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

function Sparkline({ color, points }: { color: string; points: number[] }) {
  const max = Math.max(...points, 1);
  const w = 72;
  const h = 28;
  const step = w / Math.max(points.length - 1, 1);
  const d = points
    .map((p, i) => {
      const x = i * step;
      const y = h - (p / max) * (h - 4) - 2;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 h-7 w-[4.5rem]" aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function MetricTile({
  label,
  value,
  color,
  series,
}: {
  label: string;
  value: number | string;
  color: string;
  series: number[];
}) {
  return (
    <article className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-[var(--text-muted)]">{label}</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-[var(--text-primary)]">{value}</p>
        </div>
        <Sparkline color={color} points={series} />
      </div>
    </article>
  );
}

function Donut({
  completed,
  pending,
  overdue,
}: {
  completed: number;
  pending: number;
  overdue: number;
}) {
  const total = Math.max(completed + pending + overdue, 1);
  const c = 2 * Math.PI * 36;
  const segs = [
    { n: completed, color: "#34d399" },
    { n: pending, color: "#60a5fa" },
    { n: overdue, color: "#fb7185" },
  ];
  let offset = 0;
  return (
    <div className="relative mx-auto flex size-36 items-center justify-center">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r="36" fill="none" stroke="var(--border)" strokeWidth="12" />
        {segs.map((s) => {
          const len = (s.n / total) * c;
          const el = (
            <circle
              key={s.color}
              cx="50"
              cy="50"
              r="36"
              fill="none"
              stroke={s.color}
              strokeWidth="12"
              strokeDasharray={`${len} ${c - len}`}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-[var(--text-primary)]">{completed + pending + overdue}</span>
        <span className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">Total</span>
      </div>
    </div>
  );
}

function WeekChart({
  labels,
  calls,
  emails,
  tasks,
}: {
  labels: string[];
  calls: number[];
  emails: number[];
  tasks: number[];
}) {
  const w = 520;
  const h = 180;
  const pad = 28;
  const max = Math.max(...calls, ...emails, ...tasks, 1);
  const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(labels.length - 1, 1);
  const y = (v: number) => h - pad - (v / max) * (h - pad * 2);
  const path = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-44 w-full">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => (
        <line
          key={t}
          x1={pad}
          x2={w - pad}
          y1={y(max * t)}
          y2={y(max * t)}
          stroke="var(--border)"
          strokeWidth="1"
        />
      ))}
      <path d={path(calls)} fill="none" stroke="#2563eb" strokeWidth="2.5" />
      <path d={path(emails)} fill="none" stroke="#7c3aed" strokeWidth="2.5" />
      <path d={path(tasks)} fill="none" stroke="#059669" strokeWidth="2.5" />
      {labels.map((label, i) => (
        <text key={label} x={x(i)} y={h - 8} textAnchor="middle" fill="currentColor" className="text-[var(--text-muted)]" fontSize="10">
          {label}
        </text>
      ))}
    </svg>
  );
}

export default async function StaffDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab = TABS.find((t) => t === tab) ?? null;
  const profile = await requireEmployee();
  // Other positions leave this page for their own portal. Student Counsellor stays
  // and sees the same workspace overview as the staff portal.
  const positioned =
    isPositionCode(profile.positionCode) && profile.positionCode !== "founder_ceo";
  const staffDashboard = usesExistingStaffPortal(profile.positionCode);
  const inPortal = positioned && !staffDashboard;
  if (!initialTab && inPortal) {
    redirect(getHomePath(profile));
  }
  const supabase = await createClient();
  // The position portal hides the overview widgets, so their queries are skipped there.
  const SKIPPED_QUERY = { data: null, error: null, count: 0 } as const;
  const SKIPPED_EVENTS = { ok: false, events: [] } as const;
  const now = new Date();
  const workDate = now.toLocaleDateString("en-CA", { timeZone: TIMEZONE });
  const hour = Number(
    now.toLocaleString("en-GB", { timeZone: TIMEZONE, hour: "2-digit", hour12: false }),
  );
  const firstName = profile.fullName.split(" ")[0] || profile.fullName;

  const weekStart = new Date(`${workDate}T00:00:00+05:30`);
  weekStart.setDate(weekStart.getDate() - 6);
  const weekStartKey = weekStart.toLocaleDateString("en-CA", { timeZone: TIMEZONE });

  const [
    leads,
    tasks,
    leave,
    official,
    details,
    followupsToday,
    followupsWeek,
    reminders,
    upcomingEvents,
  ] = await Promise.all([
    supabase
      .from("leads")
      .select("id, student_name, status, pipeline_stage")
      .eq("assigned_to", profile.id)
      .limit(200),
    loadVisibleTasks(
      supabase,
      profile.id,
      "id, title, description, status, priority, category, progress_percent, progress_notes, due_at, work_date, created_at, completed_at, sort_order",
      250,
    ),
    inPortal
      ? Promise.resolve(SKIPPED_QUERY)
      : supabase
          .from("leave_requests")
          .select("id", { count: "exact", head: true })
          .eq("employee_id", profile.id)
          .in("status", ["pending_hr", "pending_admin"]),
    supabase
      .from("attendance")
      .select("id, check_in_at, check_out_at")
      .eq("employee_id", profile.id)
      .eq("work_date", workDate)
      .maybeSingle(),
    supabase
      .from("staff_daily_attendance")
      .select("check_in_at, work_mode, mood, mood_label, focus, is_late, eod_summary, eod_blockers, eod_tomorrow, eod_incomplete, eod_incomplete_reason, eod_achievements, eod_completion, eod_leads_contacted, eod_registrations, eod_offers, eod_declaration, eod_status, eod_submitted_at, eod_review_comment, eod_total_tasks, eod_completed_tasks, eod_in_progress_tasks, eod_pending_tasks, eod_overdue_tasks, report_data, pdf_path")
      .eq("user_id", profile.id)
      .eq("work_date", workDate)
      .maybeSingle(),
    inPortal
      ? Promise.resolve(SKIPPED_QUERY)
      : supabase
          .from("lead_followups")
          .select("id, interaction_type, created_at, lead_id, notes")
          .gte("created_at", `${workDate}T00:00:00+05:30`)
          .lte("created_at", `${workDate}T23:59:59+05:30`)
          .limit(100),
    inPortal
      ? Promise.resolve(SKIPPED_QUERY)
      : supabase
          .from("lead_followups")
          .select("id, interaction_type, created_at")
          .gte("created_at", `${weekStartKey}T00:00:00+05:30`)
          .limit(500),
    inPortal
      ? Promise.resolve(SKIPPED_QUERY)
      : supabase
          .from("lead_followups")
          .select("id", { count: "exact", head: true })
          .not("next_followup_at", "is", null)
          .gte("next_followup_at", `${workDate}T00:00:00+05:30`)
          .lte("next_followup_at", `${workDate}T23:59:59+05:30`),
    inPortal
      ? Promise.resolve(SKIPPED_EVENTS)
      : listUpcomingEvents({ role: profile.role, includePastHours: 12, limit: 8 }),
  ]);

  const students: StudentOption[] = (leads.data ?? []).map((l: Record<string, unknown>) => ({
    id: String(l.id),
    name: leadName(l),
    stage: leadStage(l),
  }));

  const taskRows: TaskRow[] = (tasks.data ?? [])
    .map((t: Record<string, unknown>) => ({
      id: String(t.id),
      title: String(t.title ?? "Untitled task"),
      description: (t.description as string | null) ?? null,
      status: String(t.status ?? "todo"),
      priority: (t.priority as string | null) ?? null,
      category: (t.category as string | null) ?? null,
      progress: Number(t.progress ?? t.progress_percent ?? 0) || 0,
      progressNotes: (t.progress_notes as string | null) ?? null,
      due: (t.due_at ?? t.due_date ?? null) as string | null,
      workDate: (t.work_date as string | null) ?? null,
      createdAt: (t.created_at as string | null) ?? null,
      completedAt: (t.completed_at as string | null) ?? null,
      sortOrder: Number(t.sort_order ?? 0) || 0,
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.due ?? "9999").localeCompare(b.due ?? "9999"));

  const o = official.data as { id: string; check_in_at: string; check_out_at: string | null } | null;
  const d = (details.error ? null : details.data) as Omit<AttendanceRow, "has_details"> | null;
  const checkIn = o?.check_in_at ?? d?.check_in_at ?? null;
  const attendance: AttendanceRow | null = checkIn
    ? {
        has_details: Boolean(d),
        id: o?.id ?? null,
        check_in_at: checkIn,
        check_out_at: o?.check_out_at ?? null,
        work_mode: d?.work_mode ?? "",
        mood: d?.mood ?? null,
        mood_label: d?.mood_label ?? null,
        focus: d?.focus ?? null,
        is_late: d?.is_late ?? false,
        eod_summary: d?.eod_summary ?? null,
        eod_blockers: d?.eod_blockers ?? null,
        eod_tomorrow: d?.eod_tomorrow ?? null,
        eod_incomplete: d?.eod_incomplete ?? null,
        eod_incomplete_reason: d?.eod_incomplete_reason ?? null,
        eod_achievements: d?.eod_achievements ?? null,
        eod_completion: d?.eod_completion ?? null,
        eod_leads_contacted: d?.eod_leads_contacted ?? null,
        eod_registrations: d?.eod_registrations ?? null,
        eod_offers: d?.eod_offers ?? null,
        eod_declaration: d?.eod_declaration ?? null,
        eod_status: d?.eod_status ?? "draft",
        eod_submitted_at: d?.eod_submitted_at ?? null,
        eod_review_comment: d?.eod_review_comment ?? null,
        eod_total_tasks: d?.eod_total_tasks ?? 0,
        eod_completed_tasks: d?.eod_completed_tasks ?? 0,
        eod_in_progress_tasks: d?.eod_in_progress_tasks ?? 0,
        eod_pending_tasks: d?.eod_pending_tasks ?? 0,
        eod_overdue_tasks: d?.eod_overdue_tasks ?? 0,
        report_data: (d?.report_data as Record<string, unknown> | null) ?? null,
        pdf_path: d?.pdf_path ?? null,
      }
    : null;

  const openCount = taskRows.filter((t) => !isDoneStatus(t.status)).length;
  const doneCount = taskRows.length - openCount;
  const overdueCount = taskRows.filter((t) => {
    if (isDoneStatus(t.status) || !t.due) return false;
    return String(t.due).slice(0, 10) < workDate;
  }).length;
  const loadFailed = [leads.error, tasks.error, leave.error, official.error, details.error].some(Boolean);

  const todayRows = ((followupsToday.data ?? []) as Array<{ interaction_type: string; created_at: string; notes?: string }>).filter(Boolean);
  const callsToday = todayRows.filter((r) => r.interaction_type === "call").length;
  const waToday = todayRows.filter((r) => r.interaction_type === "whatsapp" || r.interaction_type === "message").length;
  const emailToday = todayRows.filter((r) => r.interaction_type === "email").length;
  const followupsDueToday = reminders.error ? 0 : reminders.count ?? 0;

  const weekLabels: string[] = [];
  const callsSeries: number[] = [];
  const waSeries: number[] = [];
  const emailSeries: number[] = [];
  const taskSeries: number[] = [];
  const weekFu = (followupsWeek.data ?? []) as Array<{ interaction_type: string; created_at: string }>;

  for (let i = 6; i >= 0; i -= 1) {
    const day = new Date(`${workDate}T12:00:00+05:30`);
    day.setDate(day.getDate() - i);
    const key = day.toLocaleDateString("en-CA", { timeZone: TIMEZONE });
    weekLabels.push(
      day.toLocaleDateString("en-GB", { timeZone: TIMEZONE, day: "numeric", month: "short" }),
    );
    const dayFu = weekFu.filter((f) => String(f.created_at).slice(0, 10) === key);
    callsSeries.push(dayFu.filter((f) => f.interaction_type === "call").length);
    waSeries.push(
      dayFu.filter((f) => f.interaction_type === "whatsapp" || f.interaction_type === "message").length,
    );
    emailSeries.push(dayFu.filter((f) => f.interaction_type === "email").length);
    taskSeries.push(
      taskRows.filter((t) => {
        const created = t.createdAt ? String(t.createdAt).slice(0, 10) : null;
        const due = t.due ? String(t.due).slice(0, 10) : null;
        const work = t.workDate ? String(t.workDate).slice(0, 10) : null;
        return created === key || due === key || work === key;
      }).length,
    );
  }

  const recentActivities: Array<{ title: string; meta: string; tone: string }> = [];
  if (checkIn) {
    recentActivities.push({
      title: `Checked in at ${new Date(checkIn).toLocaleTimeString("en-GB", {
        timeZone: TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
      })}`,
      meta: attendance?.work_mode ? String(attendance.work_mode) : "Office",
      tone: "bg-emerald-400",
    });
  }
  for (const t of taskRows.filter((x) => isDoneStatus(x.status)).slice(0, 2)) {
    recentActivities.push({
      title: `Task completed: ${t.title}`,
      meta: t.completedAt
        ? new Date(t.completedAt).toLocaleDateString("en-GB", { timeZone: TIMEZONE })
        : "Recently",
      tone: "bg-sky-400",
    });
  }
  for (const l of students.slice(0, 2)) {
    recentActivities.push({
      title: `Lead in pipeline: ${l.name}`,
      meta: l.stage || "Assigned",
      tone: "bg-violet-400",
    });
  }
  if (!recentActivities.length) {
    recentActivities.push({
      title: "No recent activity yet",
      meta: "Check in to start your day",
      tone: "bg-slate-500",
    });
  }

  // Next unfinished event only (chronological - do not prefer image over newer events).
  const nextEvent = upcomingEvents.ok ? upcomingEvents.events[0] ?? null : null;
  const scheduleDate = nextEvent
    ? new Date(nextEvent.starts_at).toLocaleDateString("en-US", {
        timeZone: TIMEZONE,
        weekday: "short",
        month: "short",
        day: "numeric",
      })
    : now.toLocaleDateString("en-US", {
        timeZone: TIMEZONE,
        weekday: "short",
        month: "short",
        day: "numeric",
      });
  const scheduleTime = nextEvent
    ? [
        new Date(nextEvent.starts_at).toLocaleTimeString("en-GB", {
          timeZone: TIMEZONE,
          hour: "2-digit",
          minute: "2-digit",
        }),
        nextEvent.ends_at
          ? new Date(nextEvent.ends_at).toLocaleTimeString("en-GB", {
              timeZone: TIMEZONE,
              hour: "2-digit",
              minute: "2-digit",
            })
          : null,
      ]
        .filter(Boolean)
        .join(" - ")
    : "No schedule";
  const scheduleTitle = nextEvent?.title || "No upcoming event";
  const scheduleLocation = nextEvent?.location || "-";
  const scheduleImage = nextEvent?.image_url || null;

  return (
    <div className="space-y-4">
      {inPortal ? (
        <SectionHeading
          eyebrow="My Work"
          title="Attendance"
          description="Check in, build your to-do list, work through your tasks and file your end-of-day report. Submitting a report never checks you out."
        />
      ) : null}
      {!inPortal ? (
        <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {greeting(hour)}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Your workspace overview for today</p>
        </div>
      </div>

      {loadFailed ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
        >
          Some dashboard data could not be loaded. Refresh or contact HR.
        </p>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricTile label="Calls Today" value={followupsToday.error ? "-" : callsToday} color="#60a5fa" series={callsSeries} />
          <MetricTile
            label="WhatsApp Sent"
            value={followupsToday.error ? "-" : waToday}
            color="#34d399"
            series={waSeries}
          />
          <MetricTile label="Emails Logged" value={followupsToday.error ? "-" : emailToday} color="#a78bfa" series={emailSeries} />
          <MetricTile label="Active Leads" value={leads.error ? "-" : students.length} color="#22d3ee" series={taskSeries} />
        </div>

        <aside className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-4 shadow-sm dark:border-[var(--border)] dark:from-[#152033] dark:to-[var(--bg-card)]">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">Stay Focused</p>
          <p className="mt-2 text-sm leading-6 text-slate-700 dark:text-slate-200">
            <span className="font-semibold text-slate-900 dark:text-slate-50">{openCount} pending tasks</span>
            {" "}and{" "}
            <span className="font-semibold text-slate-900 dark:text-slate-50">{followupsDueToday} follow-ups</span>
            {" "}today
          </p>
          <Link
            href="/staff/task-board"
            className="mt-4 inline-flex h-9 items-center rounded-lg bg-sky-500 px-3 text-xs font-semibold text-white hover:bg-sky-600"
          >
            View Tasks
          </Link>
        </aside>
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_16rem_14rem]">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Workspace Overview</h2>
              <p className="text-[11px] text-[var(--text-muted)]">Last 7 days · Calls, Emails, Tasks</p>
            </div>
            <div className="flex flex-wrap gap-3 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-sky-500" /> Calls</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-violet-500" /> Emails</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-emerald-500" /> Tasks</span>
            </div>
          </div>
          <WeekChart labels={weekLabels} calls={callsSeries} emails={emailSeries} tasks={taskSeries} />
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Task Summary</h2>
          <div className="mt-3">
            <Donut completed={doneCount} pending={openCount} overdue={overdueCount} />
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-[var(--text-muted)]">
            <li className="flex justify-between"><span>Completed</span><span className="tabular-nums font-semibold text-emerald-600">{doneCount}</span></li>
            <li className="flex justify-between"><span>Pending</span><span className="tabular-nums font-semibold text-sky-600">{openCount}</span></li>
            <li className="flex justify-between"><span>Overdue</span><span className="tabular-nums font-semibold text-rose-600">{overdueCount}</span></li>
          </ul>
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">Quick Actions</h2>
          <div className="space-y-2">
            {[
              { label: "Log a Call", href: "/staff/leads/centre?tab=phone_calls", primary: true, icon: Phone },
              { label: "Send WhatsApp", href: "/staff/communications", icon: MessageSquare },
              { label: "Add Task", href: "/staff/task-board", icon: ListTodo },
              ...(canCreateLead(profile)
                ? [{ label: "Add Lead", href: "/staff/leads/new", icon: Plus }]
                : []),
              { label: "New Reminder", href: "/staff/reminders", icon: Bell },
            ].map((a) => (
              <Link
                key={a.label}
                href={a.href}
                className={`flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${
                  a.primary
                    ? "bg-sky-500 text-white hover:bg-sky-600"
                    : "border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-sky-400"
                }`}
              >
                <a.icon className="size-4" />
                {a.label}
              </Link>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_1fr]">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Recent Activities</h2>
          <ol className="mt-4 space-y-4">
            {recentActivities.slice(0, 5).map((item) => (
              <li key={`${item.title}-${item.meta}`} className="flex gap-3">
                <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${item.tone}`} />
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">{item.title}</p>
                  <p className="text-xs text-[var(--text-muted)]">{item.meta}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
          <div className="grid min-h-[11.5rem] sm:grid-cols-[minmax(0,1fr)_11rem]">
            <div className="flex flex-col justify-between p-4">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">Upcoming Schedule</h2>
                <p className="mt-3 text-lg font-semibold text-[var(--text-primary)]">{scheduleDate}</p>
                <p className="mt-2 inline-flex items-start gap-1.5 text-sm text-[var(--text-primary)]">
                  <CalendarDays className="mt-0.5 size-4 shrink-0 text-sky-600" />
                  <span>
                    {scheduleTitle}
                    <span className="text-[var(--text-muted)]"> · {scheduleTime}</span>
                  </span>
                </p>
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <MapPin className="size-3.5 shrink-0" />
                  {scheduleLocation}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[var(--text-muted)]">
                  Leave pending: {leave.error ? "-" : leave.count ?? 0}
                </span>
                <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[var(--text-muted)]">
                  Done {doneCount}
                </span>
                {nextEvent ? (
                  <Link
                    href="/staff/events"
                    className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 font-semibold text-sky-700 hover:bg-sky-100"
                  >
                    View event
                  </Link>
                ) : null}
              </div>
            </div>
            <div className="relative min-h-[10rem] overflow-hidden bg-[var(--bg-elevated)] sm:min-h-0">
              {scheduleImage ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={scheduleImage}
                    alt={nextEvent ? `${nextEvent.title} cover` : "Event cover"}
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-l from-transparent via-transparent to-[color-mix(in_srgb,var(--bg-card)_45%,transparent)]"
                    aria-hidden
                  />
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-sky-50 to-slate-100 px-3 text-center">
                  <CalendarDays className="size-8 text-sky-500" aria-hidden />
                  <p className="text-xs font-semibold text-slate-700">
                    {nextEvent ? "No cover image uploaded" : "No upcoming event"}
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
        </>
      ) : null}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Today&apos;s workspace</h2>
            <p className="text-[11px] text-[var(--text-muted)]">Attendance, to-do builder, and end-of-day flow</p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5">
              <CheckCircle2 className="size-3 text-emerald-500" />
              Done {doneCount}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5">
              <ClipboardList className="size-3" />
              {workDate}
            </span>
          </div>
        </div>

        <DailyPlanner
          students={students}
          tasks={taskRows}
          attendance={attendance}
          staffName={profile.fullName}
          initialTab={initialTab}
          focusAreas={getFocusAreasFor(profile.positionCode)}
          showStudents={positionUsesLeads(profile.positionCode)}
          historySlot={
            <Suspense
              fallback={
                <p className="rounded-xl border border-slate-200 px-4 py-6 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Loading attendance history...
                </p>
              }
            >
              <AttendanceCenter role="staff" userId={profile.id} variant="history" />
            </Suspense>
          }
        />
      </section>
    </div>
  );
}
