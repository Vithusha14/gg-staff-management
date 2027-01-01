import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { notificationKind } from "@/lib/notifications/links";
import { createClient } from "@/lib/supabase/server";
import { loadVisibleTasks } from "@/lib/tasks/visible-tasks";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TaskNotice = {
  id: string;
  notification_type: string;
  body: string;
};

export function storedTaskId(type: string) {
  const separator = type.indexOf(":");
  if (separator < 0) return null;
  const id = type.slice(separator + 1).trim();
  return UUID.test(id) ? id : null;
}

export async function resolveTaskTargetsForUser(userId: string, notifications: TaskNotice[]) {
  const supabase = await createClient();
  return resolveTaskTargets(supabase, userId, notifications);
}

function titleFromBody(body: string) {
  const match = /[“"]([^”"]+)[”"]/.exec(body);
  return match?.[1]?.trim() || null;
}

export async function resolveTaskTargets(
  supabase: SupabaseClient,
  userId: string,
  notifications: TaskNotice[],
): Promise<Map<string, string>> {
  const targets = new Map<string, string>();
  const unresolved: TaskNotice[] = [];

  for (const item of notifications) {
    if (!notificationKind(item.notification_type).startsWith("task_")) continue;
    const stored = storedTaskId(item.notification_type);
    if (stored) targets.set(item.id, stored);
    else unresolved.push(item);
  }

  if (unresolved.length === 0) return targets;

  const visible = await loadVisibleTasks(supabase, userId, "id, title");
  const byTitle = new Map<string, string[]>();
  for (const row of visible.data) {
    const title = String(row.title ?? "").trim();
    const id = String(row.id ?? "");
    if (!title || !UUID.test(id)) continue;
    const list = byTitle.get(title) ?? [];
    list.push(id);
    byTitle.set(title, list);
  }

  for (const item of unresolved) {
    const title = titleFromBody(item.body);
    if (!title) continue;
    const matches = byTitle.get(title) ?? [];
    if (matches.length === 1) targets.set(item.id, matches[0]);
  }

  return targets;
}
