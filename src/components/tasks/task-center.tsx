import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CreateTaskForm, TaskProgressForm } from "@/components/tasks/task-forms";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";
import { StaffTaskBoard, type StaffBoardTask } from "@/components/tasks/staff-task-board";

type TaskRecord = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  progress_percent: number;
  created_by: string;
  assigned_to: string | null;
  due_at: string | null;
  created_at: string;
};

type ProfileName = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

const statusClass: Record<string, string> = {
  todo: "bg-slate-100 text-slate-700",
  in_progress: "bg-sky-50 text-sky-800",
  blocked: "bg-red-50 text-red-800",
  completed: "bg-emerald-50 text-emerald-800",
  cancelled: "bg-slate-100 text-slate-500",
};

function displayName(profile: ProfileName) {
  return [profile.first_name, profile.last_name]
    .filter((name): name is string => Boolean(name?.trim()))
    .join(" ") || "Team member";
}

export async function TaskCenter({
  role,
  userId,
  planner = false,
}: {
  role: AppRole;
  userId: string;
  planner?: boolean;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("tasks")
    .select("id, title, description, status, priority, progress_percent, created_by, assigned_to, due_at, created_at")
    .order("due_at", { ascending: true, nullsFirst: false })
    .limit(100);
  if (planner) query = query.not("due_at", "is", null);
  const { data, error } = await query;
  let tasks = (data ?? []) as TaskRecord[];
  if (planner) {
    tasks = tasks.filter((task) => task.status !== "completed" && task.status !== "cancelled");
  }

  let profileRows: ProfileName[] = [];
  let staffOptions: { id: string; name: string }[] = [];
  let profileError = false;
  if (!error && tasks.length > 0) {
    const ids = [...new Set(tasks.flatMap((task) => [task.created_by, task.assigned_to].filter((id): id is string => Boolean(id))))];
    const { data: profiles, error: namesError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", ids);
    if (namesError) {
      profileError = true;
    } else {
      profileRows = (profiles ?? []) as ProfileName[];
    }
  }

  if (role === "admin" || role === "hr_manager") {
    const { data: staff, error: staffError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .eq("role", "staff")
      .eq("employment_status", "active")
      .order("first_name");
    if (staffError) {
      profileError = true;
    } else {
      staffOptions = ((staff ?? []) as ProfileName[]).map((person) => ({
        id: person.id,
        name: displayName(person),
      }));
    }
  }

  const names = new Map(profileRows.map((profile) => [profile.id, displayName(profile)]));
  const fmtWhen = (iso: string | null) => {
    if (!iso) return "No due date";
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  const byStaff =
    role === "hr_manager" || role === "admin"
      ? [
          ...staffOptions.map((person) => ({
            id: person.id,
            name: person.name,
            items: tasks.filter((t) => t.assigned_to === person.id),
          })),
          {
            id: "unassigned",
            name: "Unassigned",
            items: tasks.filter((t) => !t.assigned_to),
          },
        ].filter((g) => g.items.length > 0 || g.id !== "unassigned")
      : [];

  const columns = [
    { key: "todo", label: "To Do", match: (s: string) => s === "todo" || !s },
    { key: "in_progress", label: "In Progress", match: (s: string) => s === "in_progress" },
    { key: "blocked", label: "Blocked", match: (s: string) => s === "blocked" },
    {
      key: "completed",
      label: "Done",
      match: (s: string) => s === "completed" || s === "cancelled",
    },
  ] as const;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow={planner ? "Scheduling" : "Work management"}
        title={
          planner
            ? "Planner"
            : role === "staff"
              ? "My Tasks"
              : role === "hr_manager"
                ? "Task Monitoring"
                : "Tasks"
        }
        description={
          planner
            ? "Upcoming, incomplete tasks with a database due date."
            : role === "hr_manager"
              ? "Staff-by-staff Trello board with due dates, progress and history timestamps."
              : "Create tasks and track progress using the existing task workflow."
        }
      />
      {role === "admin" || role === "staff" ? (
        <CreateTaskForm role={role} staffOptions={staffOptions} />
      ) : null}
      {error || profileError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Tasks could not be loaded completely. Please refresh or contact an administrator.
        </p>
      ) : tasks.length === 0 ? (
        <EmptyState
          title={planner ? "No upcoming tasks" : "No tasks found"}
          description="Tasks visible to your account will appear here."
        />
      ) : role === "staff" ? (
        <StaffTaskBoard tasks={tasks as StaffBoardTask[]} />
      ) : role === "hr_manager" ? (
        <div className="space-y-6">
          {byStaff.map((group) => (
            <section
              key={group.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[var(--text-primary)]">{group.name}</h2>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {group.items.length} task{group.items.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="grid gap-3 lg:grid-cols-4">
                {columns.map((col) => {
                  const items = group.items.filter((t) => col.match(t.status));
                  return (
                    <div
                      key={col.key}
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-2.5"
                    >
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                        {col.label} · {items.length}
                      </p>
                      <div className="space-y-2">
                        {items.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-[var(--border)] px-2 py-4 text-center text-[11px] text-[var(--text-muted)]">
                            Empty
                          </p>
                        ) : (
                          items.map((task) => (
                            <article
                              key={task.id}
                              className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-3"
                            >
                              <p className="text-sm font-semibold text-[var(--text-primary)]">{task.title}</p>
                              <p className="mt-1 text-[11px] font-medium capitalize text-[var(--text-secondary)]">
                                {task.priority} · {task.progress_percent}%
                              </p>
                              <p className="mt-1 text-[11px] font-medium text-sky-700">
                                Due {fmtWhen(task.due_at)}
                              </p>
                              <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                                Created {fmtWhen(task.created_at)}
                                {task.created_by
                                  ? ` · by ${
                                      task.created_by === userId
                                        ? "you"
                                        : names.get(task.created_by) ?? "team"
                                    }`
                                  : ""}
                              </p>
                            </article>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <article
              key={task.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-[var(--text-primary)]">{task.title}</h3>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass[task.status] ?? "bg-slate-100 text-slate-700"}`}
                    >
                      {task.status.replace(/_/g, " ")}
                    </span>
                    <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold capitalize text-[var(--text-secondary)]">
                      {task.priority}
                    </span>
                  </div>
                  {task.description ? (
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">
                      {task.description}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs font-medium text-[var(--text-muted)]">
                    {task.created_by === userId
                      ? "Created by you"
                      : names.has(task.created_by)
                        ? `Created by ${names.get(task.created_by)}`
                        : "Task"}
                    {task.assigned_to
                      ? ` · Assigned to ${task.assigned_to === userId ? "you" : names.get(task.assigned_to) ?? "team member"}`
                      : " · Unassigned"}
                    {` · Due ${fmtWhen(task.due_at)}`}
                    {` · History ${fmtWhen(task.created_at)}`}
                  </p>
                </div>
                <div className="min-w-[180px] text-right">
                  <p className="text-sm font-bold text-[var(--text-primary)]">{task.progress_percent}%</p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div className="h-full rounded-full bg-sky-500" style={{ width: `${task.progress_percent}%` }} />
                  </div>
                </div>
              </div>
              <div className="mt-4 border-t border-[var(--border)] pt-4">
                <TaskProgressForm id={task.id} status={task.status} progress={task.progress_percent} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
