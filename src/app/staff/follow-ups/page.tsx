import type { Metadata } from "next";
import type { ReactNode } from "react";
import { FollowupFeed } from "@/components/leads/followup-feed";
import { MyFollowupHub, type HistoryReport, type HistoryTaskDay } from "@/components/staff/my-followup-hub";
import { StaffEmployeeFollowups } from "@/components/staff/staff-employee-followups";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireEmployee } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { TIMEZONE, isDoneStatus, isPendingStatus } from "@/app/staff/dashboard/daily-config";

export const instant = false;

export const metadata: Metadata = { title: "My Follow-Up | Global Guidance" };

export default async function StaffFollowupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireEmployee();
  const params = await searchParams;
  const viewParam = typeof params.view === "string" ? params.view : "leads";
  const initialView =
    viewParam === "tasks" ||
    viewParam === "reports" ||
    viewParam === "analytics" ||
    viewParam === "staff"
      ? viewParam
      : "leads";

  const supabase = await createClient();
  const [tasksRes, reportsRes] = await Promise.all([
    supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(500),
    supabase
      .from("staff_daily_attendance")
      .select(
        "id, work_date, eod_status, eod_completed_tasks, eod_pending_tasks, eod_total_tasks, eod_submitted_at, eod_leads_contacted",
      )
      .eq("user_id", profile.id)
      .order("work_date", { ascending: false })
      .limit(90),
  ]);

  const byDate = new Map<string, HistoryTaskDay>();
  for (const raw of (tasksRes.data ?? []) as Record<string, unknown>[]) {
    const due = raw.due_at ?? raw.due_date ?? raw.created_at;
    const date =
      (raw.work_date ? String(raw.work_date).slice(0, 10) : null) ||
      new Date(String(due)).toLocaleDateString("en-CA", { timeZone: TIMEZONE });
    const status = String(raw.status ?? "todo");
    const day = byDate.get(date) ?? {
      date,
      total: 0,
      completed: 0,
      pending: 0,
      inProgress: 0,
      blocked: 0,
      tasks: [],
    };
    day.total += 1;
    if (isDoneStatus(status)) day.completed += 1;
    else if (status === "blocked") day.blocked += 1;
    else if (status === "in_progress") day.inProgress += 1;
    else if (isPendingStatus(status)) day.pending += 1;
    else day.pending += 1;
    day.tasks.push({
      id: String(raw.id),
      title: String(raw.title ?? "Untitled"),
      status,
      priority: (raw.priority as string | null) ?? null,
    });
    byDate.set(date, day);
  }

  const taskDays = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));

  const reports: HistoryReport[] = ((reportsRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    date: String(r.work_date).slice(0, 10),
    status: String(r.eod_status ?? "draft"),
    completed: Number(r.eod_completed_tasks ?? 0),
    pending: Number(r.eod_pending_tasks ?? 0),
    total: Number(r.eod_total_tasks ?? 0),
    submittedAt: (r.eod_submitted_at as string | null) ?? null,
    hasPdf: Boolean((r as { pdf_path?: string | null }).pdf_path) || ["submitted", "under_review", "reviewed"].includes(String(r.eod_status ?? "")),
    leadContacted: Number(r.eod_leads_contacted ?? 0),
  }));

  const leadSlot: ReactNode = (
    <FollowupFeed rolePrefix="staff" searchParams={params} />
  );
  const staffSlot: ReactNode = <StaffEmployeeFollowups employeeId={profile.id} />;

  return (
    <div className="space-y-6">
      <SectionHeading
        title="History & productivity"
        description="Lead follow-ups, HR/Admin follow-ups, daily task history, report archive, and your personal productivity analytics."
      />
      <MyFollowupHub
        leadFollowupsSlot={leadSlot}
        staffFollowupsSlot={staffSlot}
        taskDays={taskDays}
        reports={reports}
        initialView={initialView}
      />
    </div>
  );
}
