import type { Metadata } from "next";
import { requireEmployee } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { TIMEZONE, isDoneStatus, leadStage } from "../dashboard/daily-config";
import { TaskBoard, type BoardTask, type Rank } from "./task-board";

export const metadata: Metadata = {
  title: "Task Board | Global Guidance",
};

export const instant = false;

const dayKey = (value: string | Date) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: TIMEZONE });

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

function rankOf(priority: unknown): Rank {
  const p = String(priority ?? "").toLowerCase();
  if (["urgent", "critical", "p1"].includes(p)) return 1;
  if (["high", "p2"].includes(p)) return 2;
  if (["low", "p4"].includes(p)) return 4;
  return 3;
}

export default async function TaskBoardPage() {
  const profile = await requireEmployee();
  const supabase = await createClient();
  const now = new Date();
  const today = dayKey(now);

  const [tasksRes, leadsRes, attendanceRes] = await Promise.all([
    supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(500),
    supabase.from("leads").select("*").eq("assigned_to", profile.id).limit(200),
    supabase
      .from("attendance")
      .select("id, check_in_at, check_out_at")
      .eq("employee_id", profile.id)
      .eq("work_date", today)
      .maybeSingle(),
  ]);

  // Full history for planner views (grid / schedule / charts), not only today.
  const tasks: BoardTask[] = ((tasksRes.data ?? []) as Record<string, unknown>[]).map((t) => {
    const due = (t.due_at ?? t.due_date ?? t.due_on ?? t.deadline ?? null) as string | null;
    const workDate = t.work_date ? String(t.work_date).slice(0, 10) : null;
    const status = String(t.status ?? "todo");
    return {
      id: String(t.id),
      title: String(t.title ?? "Untitled task"),
      done: isDoneStatus(status),
      rank: rankOf(t.priority),
      status,
      description: (t.description as string | null) ?? null,
      category: (t.category as string | null) ?? null,
      due,
      workDate,
      assigneeId: (t.assigned_to as string | null) ?? profile.id,
      assigneeName: profile.fullName || "You",
      createdAt: (t.created_at as string | null) ?? null,
    };
  });

  const leads = (leadsRes.data ?? []) as Record<string, unknown>[];
  const visaActive = leads.filter((l) => (leadStage(l) ?? "").toLowerCase().includes("visa")).length;
  const attendance = attendanceRes.data as { id: string; check_in_at: string; check_out_at: string | null } | null;
  const pendingCount = tasks.filter((t) => !t.done && (t.status === "todo" || !t.status)).length;
  const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
  const blockedCount = tasks.filter((t) => t.status === "blocked").length;

  return (
    <TaskBoard
      tasks={tasks}
      students={leads.length}
      visaActive={visaActive}
      dateLabel={now.toLocaleDateString("en-GB", {
        timeZone: TIMEZONE,
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })}
      checkedInAt={attendance ? clock(attendance.check_in_at) : null}
      checkedOutAt={attendance?.check_out_at ? clock(attendance.check_out_at) : null}
      attendanceId={attendance?.id ?? null}
      loadFailed={Boolean(tasksRes.error || leadsRes.error || attendanceRes.error)}
      pendingCount={pendingCount}
      inProgressCount={inProgressCount}
      blockedCount={blockedCount}
      today={today}
    />
  );
}
