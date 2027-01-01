import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/** Finds tasks whose comments mention this staff member by username or full name. */
export async function loadMentionedTaskIds(
  supabase: SupabaseClient,
  taskIds: string[],
  username: string,
  fullName: string,
): Promise<Set<string>> {
  const ids = [...new Set(taskIds.filter(Boolean))];
  const names = [username, fullName]
    .map((value) => value.trim())
    .filter(Boolean);
  if (!ids.length || !names.length) return new Set();

  const { data, error } = await supabase
    .from("task_comments")
    .select("task_id, body")
    .in("task_id", ids);
  if (error) {
    console.error("[task board] Could not load task mentions:", error.message);
    return new Set();
  }

  const patterns = names.map((name) =>
    new RegExp(`@${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9._-])`, "i"),
  );
  return new Set(
    (data ?? [])
      .filter((row) => patterns.some((pattern) => pattern.test(String(row.body ?? ""))))
      .map((row) => String(row.task_id)),
  );
}
