import type { SupabaseClient } from "@supabase/supabase-js";

type TaskRow = Record<string, unknown>;

function uniqueRows(rows: TaskRow[]): TaskRow[] {
  const seen = new Set<string>();
  const out: TaskRow[] = [];
  for (const row of rows) {
    const id = String(row.id ?? "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(row);
  }
  return out;
}

/** Tasks this person owns, created, or was added to as a collaborator. */
export async function loadVisibleTasks(
  supabase: SupabaseClient,
  userId: string,
  select = "*",
  limit = 500,
): Promise<{ data: TaskRow[]; error: { message: string } | null; collabReady: boolean }> {
  const [assigned, created, members] = await Promise.all([
    supabase.from("tasks").select(select).eq("assigned_to", userId).limit(limit),
    supabase.from("tasks").select(select).eq("created_by", userId).limit(limit),
    supabase.from("task_members").select("task_id").eq("user_id", userId).limit(limit),
  ]);

  const collabReady = !members.error;
  const memberIds = ((members.data ?? []) as { task_id: string }[]).map((row) => row.task_id);
  const extra =
    memberIds.length > 0
      ? await supabase.from("tasks").select(select).in("id", memberIds).limit(limit)
      : { data: [] as TaskRow[], error: null };

  const error = assigned.error ?? created.error ?? extra.error ?? null;
  const data = uniqueRows([
    ...((assigned.data ?? []) as unknown as TaskRow[]),
    ...((created.data ?? []) as unknown as TaskRow[]),
    ...((extra.data ?? []) as unknown as TaskRow[]),
  ]).slice(0, limit);

  if (!collabReady && assigned.error) {
    return { data: [], error: assigned.error, collabReady: false };
  }

  return { data, error, collabReady };
}
