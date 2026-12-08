// src/app/staff/dashboard/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarDays, CheckCircle2, ClipboardList, ListTodo } from "lucide-react";
import { AttendanceCenter } from "@/components/attendance/attendance-center";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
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

export const metadata: Metadata = {
  title: "Staff Dashboard | Global Guidance",
};

const TABS = ["checkin", "tasks", "report", "history"] as const;

export default async function StaffDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab = TABS.find((t) => t === tab) ?? null;
  const profile = await requireRole("staff");
  const supabase = await createClient();
  const workDate = new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE });

  const [leads, tasks, leave, official, details] = await Promise.all([
    supabase.from("leads").select("*").eq("assigned_to", profile.id).limit(200),
    supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(150),
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .eq("employee_id", profile.id)
      .in("status", ["pending_hr", "pending_admin"]),
    // Official attendance record (existing table)
    supabase
      .from("attendance")
      .select("id, check_in_at, check_out_at")
      .eq("employee_id", profile.id)
      .eq("work_date", workDate)
      .maybeSingle(),
    // Plan details + evening report
    supabase
      .from("staff_daily_attendance")
      .select(
        "check_in_at, work_mode, mood, focus, is_late, eod_summary, eod_blockers, eod_tomorrow, eod_incomplete, eod_incomplete_reason, eod_completion, eod_leads_contacted, eod_registrations, eod_offers, eod_declaration, eod_status, eod_submitted_at, eod_review_comment, eod_total_tasks, eod_completed_tasks, eod_in_progress_tasks, eod_pending_tasks, eod_overdue_tasks",
      )
      .eq("user_id", profile.id)
      .eq("work_date", workDate)
      .maybeSingle(),
  ]);

  if (process.env.NODE_ENV !== "production") {
    const log = (name: string, e: { message: string } | null) =>
      e && console.error(`[staff dashboard] ${name}:`, e.message);
    log("leads", leads.error);
    log("tasks", tasks.error);
    log("leave", leave.error);
    log("attendance", official.error);
    log("daily details", details.error);
  }

  const students: StudentOption[] = (leads.data ?? []).map((l: Record<string, unknown>) => ({
    id: String(l.id),
    name: leadName(l),
    stage: leadStage(l),
  }));

  const taskRows: TaskRow[] = (tasks.data ?? [])
    .map((t: Record<string, unknown>) => ({
      id: String(t.id),
      title: String(t.title ?? "Untitled task"),
      status: String(t.status ?? "todo"),
      priority: (t.priority as string | null) ?? null,
      progress: Number(t.progress ?? t.progress_percent ?? 0) || 0,
      due: (t.due_date ?? t.due_at ?? null) as string | null,
    }))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));

  // Merge the official attendance row with the plan details.
  const o = official.data as { id: string; check_in_at: string; check_out_at: string | null } | null;
  const d = details.data as Omit<AttendanceRow, "has_details"> | null;
  const checkIn = o?.check_in_at ?? d?.check_in_at ?? null;
  const attendance: AttendanceRow | null = checkIn
    ? {
        has_details: Boolean(d),
        id: o?.id ?? null,
        check_in_at: checkIn,
        check_out_at: o?.check_out_at ?? null,
        work_mode: d?.work_mode ?? "",
        mood: d?.mood ?? null,
        focus: d?.focus ?? null,
        is_late: d?.is_late ?? false,
        eod_summary: d?.eod_summary ?? null,
        eod_blockers: d?.eod_blockers ?? null,
        eod_tomorrow: d?.eod_tomorrow ?? null,
        eod_incomplete: d?.eod_incomplete ?? null,
        eod_incomplete_reason: d?.eod_incomplete_reason ?? null,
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
      }
    : null;

  const openCount = taskRows.filter((t) => !isDoneStatus(t.status)).length;
  const doneCount = taskRows.length - openCount;
  const loadFailed = [leads.error, tasks.error, leave.error, official.error, details.error].some(Boolean);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Team workspace"
        title={`Welcome, ${profile.fullName}`}
        description="Check in, plan your day, and track your tasks in one place."
      />

      {loadFailed ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
        >
          Some of your dashboard information could not be loaded. Refresh the page or contact HR if this continues.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="My assigned leads"
          value={leads.error ? "-" : students.length}
          supportingText="Leads assigned to your account"
          icon={ClipboardList}
          tone="blue"
        />
        <MetricCard
          label="Open tasks"
          value={tasks.error ? "-" : openCount}
          supportingText="Still to be completed"
          icon={ListTodo}
          tone="cyan"
        />
        <MetricCard
          label="Completed tasks"
          value={tasks.error ? "-" : doneCount}
          supportingText="Marked as done"
          icon={CheckCircle2}
          tone="neutral"
        />
        <MetricCard
          label="Pending leave requests"
          value={leave.error ? "-" : leave.count ?? 0}
          supportingText="Awaiting HR or Admin review"
          icon={CalendarDays}
          tone="navy"
        />
      </div>

      <DailyPlanner
        students={students}
        tasks={taskRows}
        attendance={attendance}
        initialTab={initialTab}
        historySlot={
          <Suspense
            fallback={
              <p className="rounded-xl border border-slate-200 px-4 py-6 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Loading attendance history...
              </p>
            }
          >
            <AttendanceCenter role={profile.role} userId={profile.id} variant="history" />
          </Suspense>
        }
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60 sm:p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Quick access</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          {[
            ["My leads", "/staff/leads"],
            ["My follow-ups", "/staff/follow-ups"],
            ["My tasks", "/staff/tasks"],
            ["My attendance", "/staff/dashboard?tab=history"],
            ["My leave", "/staff/leave"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
