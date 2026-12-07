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

  if (role === "admin") {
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

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow={planner ? "Scheduling" : "Work management"}
        title={planner ? "Planner" : role === "staff" ? "My Tasks" : "Tasks"}
        description={
          planner
            ? "Upcoming, incomplete tasks with a database due date."
            : role === "hr_manager"
              ? "Tasks visible to HR under the existing database policies."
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
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <article key={task.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-slate-900">{task.title}</h3>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass[task.status] ?? "bg-slate-100 text-slate-700"}`}>
                      {task.status.replace(/_/g, " ")}
                    </span>
                    <span className="rounded-full bg-slate-50 px-2.5 py-1 text-xs font-semibold capitalize text-slate-600">
                      {task.priority}
                    </span>
                  </div>
                  {task.description ? (
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{task.description}</p>
                  ) : null}
                  <p className="mt-2 text-xs text-slate-500">
                    {task.created_by === userId
                      ? "Created by you"
                      : names.has(task.created_by)
                        ? `Created by ${names.get(task.created_by)}`
                        : "Task"}
                    {task.assigned_to
                      ? ` · Assigned to ${task.assigned_to === userId ? "you" : names.get(task.assigned_to) ?? "team member"}`
                      : " · Unassigned"}
                    {task.due_at ? ` · Due ${new Date(task.due_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}` : ""}
                  </p>
                </div>
                <div className="min-w-[180px] text-right">
                  <p className="text-sm font-bold text-slate-800">{task.progress_percent}%</p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-sky-600" style={{ width: `${task.progress_percent}%` }} />
                  </div>
                </div>
              </div>
              {role !== "hr_manager" ? (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <TaskProgressForm id={task.id} status={task.status} progress={task.progress_percent} />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
