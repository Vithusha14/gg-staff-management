"use server";

// src/app/staff/task-board/actions.ts

import { revalidatePath } from "next/cache";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { notifyTaskParticipants } from "@/lib/tasks/notify";
type Result = { ok: true; message: string; id?: string } | { ok: false; message: string };
type DbError = { message: string; code?: string };

// "Done" is spelled differently in different schemas. If the database rejects
// one value (check constraint 23514), the next spelling is tried.
const DONE_VALUES = ["completed", "done", "complete", "closed"];

// P1..P4 mapped to the priority words a tasks table commonly accepts.
const PRIORITY_VALUES: Record<number, string[]> = {
  1: ["urgent", "critical", "high"],
  2: ["high"],
  3: ["normal", "medium"],
  4: ["low", "normal"],
};

function fail(base: string, error: DbError): Result {
  console.error(`[task board] ${base}:`, error.message);
  return {
    ok: false,
    message: process.env.NODE_ENV !== "production" ? `${base} (${error.message})` : base,
  };
}

function refresh() {
  revalidatePath("/staff/task-board");
  revalidatePath("/staff/dashboard");
  revalidatePath("/hr/my-tasks");
  revalidatePath("/hr/dashboard");
}

async function setDone(ids: string[], done: boolean): Promise<Result> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();
  if (ids.length === 0) return { ok: true, message: "Nothing to update." };

  let last: DbError = { message: "Unknown error" };
  for (const status of done ? DONE_VALUES : ["todo"]) {
    const { data: updated, error } = await supabase
      .from("tasks")
      .update({ status })
      .in("id", ids)
      .select("id, title");
    if (!error) {
      const notices = await Promise.all(
        (updated ?? []).map((task) =>
          notifyTaskParticipants(
            supabase,
            profile.id,
            String(task.id),
            "task_update",
            done ? "Task completed" : "Task reopened",
            `${profile.fullName || "A staff member"} marked “${String(task.title ?? "Task")}" ${done ? "completed" : "to do"}.`,
          ),
        ),
      );
      refresh();
      return {
        ok: true,
        message: `${updated?.length ? (done ? "Marked as done." : "Moved back to to-do.") : "No tasks were updated."}${notices.some((sent) => !sent) ? " Some staff notifications could not be sent." : ""}`,
      };
    }
    last = error;
    if (error.code !== "23514") break;
  }
  return fail("Status could not be updated", last);
}

export async function setTaskDoneAction(taskId: string, done: boolean): Promise<Result> {
  return setDone([taskId], done);
}

export async function markAllDoneAction(taskIds: string[]): Promise<Result> {
  return setDone(taskIds.slice(0, 200), true);
}

export async function addTaskAction(title: string, rank: number): Promise<Result> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();

  const clean = title.trim().slice(0, 160);
  if (!clean) return { ok: false, message: "Enter a task title." };
  const level = [1, 2, 3, 4].includes(rank) ? rank : 3;

  const due = new Date().toISOString();

  // Read the column names from an existing row so the insert fits your table.
  const { data: sample } = await supabase
    .from("tasks")
    .select("*")
    .eq("assigned_to", profile.id)
    .limit(1);
  const keys = new Set(Object.keys((sample?.[0] as Record<string, unknown> | undefined) ?? {}));
  const dueKey = ["due_at", "due_date", "due_on", "deadline"].find((k) => keys.has(k)) ?? "due_at";
  const hasCreatedBy = keys.size ? keys.has("created_by") : true;

  let last: DbError = { message: "Unknown error" };
  for (const priority of PRIORITY_VALUES[level]) {
    const row: Record<string, unknown> = {
      title: clean,
      priority,
      status: "todo",
      assigned_to: profile.id,
      [dueKey]: due,
    };
    if (hasCreatedBy) row.created_by = profile.id;

    const { data, error } = await supabase.from("tasks").insert(row).select("id").single();
    if (!error && data) {
      refresh();
      return { ok: true, message: "Task added.", id: String(data.id) };
    }
    last = error ?? last;
    if (error?.code !== "23514") break;
  }
  return fail("Task could not be added", last);
}

/** Create a task in a specific Kanban column (status) with optional due datetime. */
export async function addColumnTaskAction(input: {
  title: string;
  status?: string;
  dueAt?: string | null;
  description?: string;
}): Promise<Result> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();

  const clean = String(input.title ?? "").trim().slice(0, 160);
  if (!clean) return { ok: false, message: "Enter a task title." };

  const statusRaw = String(input.status ?? "todo");
  const status =
    statusRaw === "in_progress" || statusRaw === "blocked" || statusRaw === "completed" || statusRaw === "todo"
      ? statusRaw
      : "todo";

  let due: string | null = null;
  if (input.dueAt) {
    const d = new Date(input.dueAt);
    if (Number.isNaN(d.getTime())) return { ok: false, message: "Invalid date/time." };
    due = d.toISOString();
  } else {
    due = new Date().toISOString();
  }

  const description = String(input.description ?? "").trim().slice(0, 4000) || null;

  const row: Record<string, unknown> = {
    title: clean,
    priority: "normal",
    status,
    assigned_to: profile.id,
    created_by: profile.id,
    due_at: due,
    description,
  };
  if (status === "completed") {
    row.completed_at = new Date().toISOString();
    row.progress_percent = 100;
  }

  const { data, error } = await supabase.from("tasks").insert(row).select("id").single();
  if (error) {
    // Retry without description if column missing
    if (/description/i.test(error.message)) {
      delete row.description;
      const retry = await supabase.from("tasks").insert(row).select("id").single();
      if (retry.error || !retry.data) return fail("Task could not be added", retry.error ?? error);
      refresh();
      return { ok: true, message: "Task added.", id: String(retry.data.id) };
    }
    return fail("Task could not be added", error);
  }
  refresh();
  return { ok: true, message: "Task added.", id: String(data.id) };
}

/** Edit title / description / due datetime / status from the board card modal. */
function statusLabel(status: string) {
  if (status === "in_progress") return "In Progress";
  if (status === "blocked") return "Review / Blocked";
  if (status === "completed") return "Completed";
  return "To Do";
}

function dueLabel(iso: string | null) {
  if (!iso) return "No due date";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export async function updateBoardTaskAction(input: {
  id: string;
  title: string;
  description?: string;
  status: string;
  dueAt: string | null;
}): Promise<Result> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();

  const id = String(input.id ?? "");
  if (!id) return { ok: false, message: "Missing task id." };

  const title = String(input.title ?? "").trim().slice(0, 160);
  if (!title) return { ok: false, message: "Task title is required." };

  const statusRaw = String(input.status ?? "todo");
  const status =
    statusRaw === "in_progress" || statusRaw === "blocked" || statusRaw === "completed" || statusRaw === "todo"
      ? statusRaw
      : "todo";

  let dueAt: string | null = null;
  if (input.dueAt) {
    const d = new Date(input.dueAt);
    if (Number.isNaN(d.getTime())) return { ok: false, message: "Invalid date/time." };
    dueAt = d.toISOString();
  }

  const description = String(input.description ?? "").trim().slice(0, 4000) || null;
  const patch: Record<string, unknown> = {
    title,
    description,
    status,
    due_at: dueAt,
  };
  if (status === "completed") {
    patch.completed_at = new Date().toISOString();
    patch.progress_percent = 100;
  } else {
    patch.completed_at = null;
  }

  const { data: updated, error } = await supabase.from("tasks").update(patch).eq("id", id).select("id, title");

  if (error) {
    if (/description/i.test(error.message)) {
      delete patch.description;
      const retry = await supabase.from("tasks").update(patch).eq("id", id).select("id");
      if (retry.error) return fail("Task could not be updated", retry.error);
      if (!retry.data?.length) return { ok: false, message: "This task cannot be updated." };
    } else {
      return fail("Task could not be updated", error);
    }
  } else if (!updated?.length) {
    return { ok: false, message: "This task cannot be updated." };
  }

  const actorName = profile.fullName?.trim() || "A staff member";
  const detail = [
    `${actorName} saved “${title}”.`,
    `Status: ${statusLabel(status)}.`,
    `Due: ${dueLabel(dueAt)}.`,
    description ? `Details: ${description}` : null,
  ]
    .filter((line): line is string => Boolean(line))
    .join(" ");
  const notified = await notifyTaskParticipants(
    supabase,
    profile.id,
    id,
    "task_update",
    "Task updated",
    detail,
  );

  refresh();
  return {
    ok: true,
    message: notified ? "Task updated." : "Task updated, but some staff notifications could not be sent.",
  };
}

/** Move card between Kanban columns (status change only). */
export async function moveBoardTaskAction(taskId: string, status: string): Promise<Result> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();
  const normalized =
    status === "in_progress" || status === "blocked" || status === "completed" || status === "todo"
      ? status
      : "todo";
  const patch: Record<string, unknown> = { status: normalized };
  if (normalized === "completed") {
    patch.completed_at = new Date().toISOString();
    patch.progress_percent = 100;
  } else {
    patch.completed_at = null;
  }
  const { data, error } = await supabase.from("tasks").update(patch).eq("id", taskId).select("id, title");
  if (error) return fail("Could not move task", error);
  if (!data?.length) return { ok: false, message: "This task cannot be updated." };
  const notified = await notifyTaskParticipants(
    supabase,
    profile.id,
    taskId,
    "task_update",
    "Task status changed",
    `${profile.fullName || "A staff member"} moved “${String(data[0].title ?? "Task")}” to ${statusLabel(normalized)}.`,
  );
  refresh();
  return { ok: true, message: notified ? "Moved." : "Moved, but some staff notifications could not be sent." };
}

export async function deleteTaskAction(taskId: string): Promise<Result> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();

  // 1) Normal delete (works when the table's RLS allows it).
  const { data, error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", taskId)
    .eq("assigned_to", profile.id)
    .select("id");

  if (!error && data && data.length > 0) {
    refresh();
    return { ok: true, message: "Task removed." };
  }

  // 2) Fallback: database function that deletes only the signed-in user's own task.
  const { data: removed, error: rpcError } = await supabase.rpc("delete_my_task", {
    p_task_id: taskId,
  });
  if (rpcError) return fail("Task could not be removed", rpcError);
  if (!removed || Number(removed) === 0) {
    return { ok: false, message: "This task cannot be removed. Ask HR if it should be." };
  }

  refresh();
  return { ok: true, message: "Task removed." };
}
