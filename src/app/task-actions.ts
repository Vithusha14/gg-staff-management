"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type TaskActionState = {
  status?: "success" | "error";
  message?: string;
};

const taskStatus = z.enum([
  "todo",
  "in_progress",
  "blocked",
  "completed",
  "cancelled",
]);
const taskId = z.string().uuid();

function value(formData: FormData, key: string) {
  const field = formData.get(key);
  return typeof field === "string" ? field : "";
}

function refreshTasks() {
  revalidatePath("/admin/tasks");
  revalidatePath("/admin/planner");
  revalidatePath("/hr/tasks");
  revalidatePath("/staff/task-board");
  revalidatePath("/hr/my-tasks");
}

export async function createTaskAction(
  _previousState: TaskActionState,
  formData: FormData,
): Promise<TaskActionState> {
  const actor = await requireAnyRole(["admin", "staff"]);
  const parsed = z
    .object({
      title: z.string().trim().min(1, "Enter a task title.").max(160),
      description: z.string().trim().max(2000),
      priority: z.enum(["low", "normal", "high", "urgent"]),
      due_at: z.string().trim().max(40),
      assigned_to: z.string().trim(),
    })
    .safeParse({
      title: value(formData, "title"),
      description: value(formData, "description"),
      priority: value(formData, "priority"),
      due_at: value(formData, "due_at"),
      assigned_to: value(formData, "assigned_to"),
    });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Review the task details.",
    };
  }

  let assignedTo: string | null = actor.role === "staff" ? actor.id : null;
  if (actor.role === "admin" && parsed.data.assigned_to) {
    const assignedId = taskId.safeParse(parsed.data.assigned_to);
    if (!assignedId.success) {
      return { status: "error", message: "Choose a valid staff member." };
    }

    const supabase = await createClient();
    const { data: assignee, error: assigneeError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", assignedId.data)
      .eq("role", "staff")
      .eq("employment_status", "active")
      .maybeSingle();

    if (assigneeError || !assignee) {
      console.error("Task assignee validation failed.", assigneeError?.code ?? "not_found");
      return { status: "error", message: "Choose an active staff member." };
    }
    assignedTo = assignee.id;
  }

  const dueAt = parsed.data.due_at
    ? new Date(parsed.data.due_at)
    : null;
  if (dueAt && Number.isNaN(dueAt.getTime())) {
    return { status: "error", message: "Enter a valid due date." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("tasks").insert({
    title: parsed.data.title,
    description: parsed.data.description || null,
    priority: parsed.data.priority,
    due_at: dueAt?.toISOString() ?? null,
    created_by: actor.id,
    assigned_to: assignedTo,
  });

  if (error) {
    console.error("Task creation failed.", error.code ?? "unknown");
    return { status: "error", message: "The task could not be created." };
  }

  refreshTasks();
  return { status: "success", message: "Task created." };
}

export async function updateTaskProgressAction(
  _previousState: TaskActionState,
  formData: FormData,
): Promise<TaskActionState> {
  await requireAnyRole(["admin", "staff"]);
  const parsed = z
    .object({
      id: taskId,
      status: taskStatus,
      progress: z.coerce.number().int().min(0).max(100),
    })
    .safeParse({
      id: value(formData, "id"),
      status: value(formData, "status"),
      progress: value(formData, "progress"),
    });

  if (!parsed.success) {
    return { status: "error", message: "Invalid task update." };
  }

  const actor = await requireAnyRole(["admin", "staff"]);
  const supabase = await createClient();
  let query = supabase
    .from("tasks")
    .update({
      status: parsed.data.status,
      progress_percent: parsed.data.progress,
    })
    .eq("id", parsed.data.id);

  if (actor.role === "staff") {
    query = query.eq("assigned_to", actor.id);
  }

  const { data, error } = await query.select("id").maybeSingle();

  if (error || !data) {
    console.error("Task update failed.", error?.code ?? "not_updated");
    return { status: "error", message: "This task could not be updated." };
  }

  refreshTasks();
  return { status: "success", message: "Task progress updated." };
}
