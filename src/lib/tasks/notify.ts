import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export async function taskParticipantIds(supabase: SupabaseClient, taskId: string): Promise<string[]> {
  const [{ data: task }, { data: members }] = await Promise.all([
    supabase.from("tasks").select("created_by, assigned_to").eq("id", taskId).maybeSingle(),
    supabase.from("task_members").select("user_id").eq("task_id", taskId),
  ]);
  const ids = new Set<string>();
  if (task?.created_by) ids.add(String(task.created_by));
  if (task?.assigned_to) ids.add(String(task.assigned_to));
  for (const row of members ?? []) ids.add(String(row.user_id));
  return [...ids];
}

export async function notifyTaskEvent(
  supabase: SupabaseClient,
  userId: string,
  taskId: string,
  type: string,
  title: string,
  body: string,
) {
  const { error } = await supabase.rpc("notify_task_event", {
    p_user_id: userId,
    p_task_id: taskId,
    p_type: type,
    p_title: title,
    p_body: body,
  });
  if (error) {
    console.error("[task notifications] Could not send task notification:", error.message);
    return false;
  }
  return true;
}

export async function notifyTaskParticipants(
  supabase: SupabaseClient,
  actorId: string,
  taskId: string,
  type: string,
  title: string,
  body: string,
) {
  const people = await taskParticipantIds(supabase, taskId);
  const results = await Promise.all(
    people
      .filter((id) => id !== actorId)
      .map((id) => notifyTaskEvent(supabase, id, taskId, type, title, body)),
  );
  return results.every(Boolean);
}
