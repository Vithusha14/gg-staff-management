import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { loadVisibleTasks } from "@/lib/tasks/visible-tasks";
import { loadMentionedTaskIds } from "@/lib/tasks/mentions";
import { TIMEZONE, isDoneStatus, leadStage } from "@/app/staff/dashboard/daily-config";
import { TaskBoard, type BoardTask, type Rank } from "@/app/staff/task-board/task-board";

export const metadata: Metadata = { title: "My Tasks | HR" };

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

export default async function HrMyTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ task?: string }>;
}) {
  const profile = await requireRole("hr_manager");
  const params = await searchParams;
  const openTaskId =
    typeof params.task === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.task)
      ? params.task
      : null;
  const supabase = await createClient();
  const now = new Date();
  const today = dayKey(now);

  const [tasksRes, leadsRes, attendanceRes, directoryRes] = await Promise.all([
    loadVisibleTasks(supabase, profile.id),
    supabase.from("leads").select("*").limit(50),
    supabase
      .from("attendance")
      .select("id, check_in_at, check_out_at")
      .eq("employee_id", profile.id)
      .eq("work_date", today)
      .maybeSingle(),
    supabase.rpc("list_task_staff_directory"),
  ]);

  const directory = ((directoryRes.data ?? []) as {
    id: string;
    full_name: string | null;
    username?: string | null;
    job_title?: string | null;
    department?: string | null;
  }[]).map((row) => {
    const fullName = row.full_name?.trim() || "Staff";
    return {
      id: row.id,
      fullName,
      username: (row.username ?? "").trim() || fullName.toLowerCase().replace(/[^a-z0-9._-]/g, "") || "staff",
      jobTitle: row.job_title ?? null,
      department: row.department ?? null,
    };
  });
  const names = new Map(directory.map((row) => [row.id, row.fullName]));

  const tasks: BoardTask[] = tasksRes.data.map((t) => {
    const due = (t.due_at ?? t.due_date ?? t.due_on ?? t.deadline ?? null) as string | null;
    const workDate = t.work_date ? String(t.work_date).slice(0, 10) : null;
    const status = String(t.status ?? "todo");
    const assigneeId = (t.assigned_to as string | null) ?? profile.id;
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
      assigneeId,
      assigneeName: names.get(assigneeId) || (assigneeId === profile.id ? profile.fullName || "You" : "Staff"),
      createdAt: (t.created_at as string | null) ?? null,
    };
  });
  const currentPerson = directory.find((person) => person.id === profile.id);
  const mentionedTaskIds = currentPerson
    ? [...(await loadMentionedTaskIds(
        supabase,
        tasks.map((task) => task.id),
        currentPerson.username,
        currentPerson.fullName,
      ))]
    : [];

  const leads = (leadsRes.data ?? []) as Record<string, unknown>[];
  const visaActive = leads.filter((l) => (leadStage(l) ?? "").toLowerCase().includes("visa")).length;
  const attendance = attendanceRes.data as
    | { id: string; check_in_at: string; check_out_at: string | null }
    | null;
  const pendingCount = tasks.filter((t) => !t.done && (t.status === "todo" || !t.status)).length;
  const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
  const blockedCount = tasks.filter((t) => t.status === "blocked").length;

  return (
    <TaskBoard
      tasks={tasks}
      mentionedTaskIds={mentionedTaskIds}
      directory={directory}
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
      loadFailed={Boolean(tasksRes.error || attendanceRes.error)}
      pendingCount={pendingCount}
      inProgressCount={inProgressCount}
      blockedCount={blockedCount}
      today={today}
      dashboardHref="/hr/dashboard"
      reportHref="/hr/end-of-day-report"
      currentUserId={profile.id}
      currentUserName={profile.fullName || "You"}
      openTaskId={openTaskId}
    />
  );
}
