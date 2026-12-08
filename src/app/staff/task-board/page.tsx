// src/app/staff/task-board/page.tsx
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { TIMEZONE, isDoneStatus, leadStage } from "../dashboard/daily-config";
import { TaskBoard, type BoardTask, type Rank } from "./task-board";

export const metadata: Metadata = {
  title: "Task Board | Global Guidance",
};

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
  const profile = await requireRole("staff");
  const supabase = await createClient();
  const now = new Date();
  const today = dayKey(now);

  const [tasksRes, leadsRes, attendanceRes] = await Promise.all([
    supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(300),
    supabase.from("leads").select("*").eq("assigned_to", profile.id).limit(200),
    supabase
      .from("attendance")
      .select("id, check_in_at, check_out_at")
      .eq("employee_id", profile.id)
      .eq("work_date", today)
      .maybeSingle(),
  ]);

  // Today's board: open tasks due today, overdue or undated, plus tasks finished today.
  const tasks: BoardTask[] = ((tasksRes.data ?? []) as Record<string, unknown>[])
    .map((t) => ({
      id: String(t.id),
      title: String(t.title ?? "Untitled task"),
      done: isDoneStatus(String(t.status ?? "todo")),
      rank: rankOf(t.priority),
      due: (t.due_at ?? t.due_date ?? t.due_on ?? t.deadline ?? null) as string | null,
    }))
    .filter((t) => {
      const day = t.due ? dayKey(t.due) : null;
      return t.done ? day === today : day === null || day <= today;
    })
    .map(({ due: _due, ...task }) => task);

  const leads = (leadsRes.data ?? []) as Record<string, unknown>[];
  const visaActive = leads.filter((l) => (leadStage(l) ?? "").toLowerCase().includes("visa")).length;
  const attendance = attendanceRes.data as { id: string; check_in_at: string; check_out_at: string | null } | null;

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
    />
  );
}
