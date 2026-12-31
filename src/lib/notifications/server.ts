import "server-only";

import { z } from "zod";
import { isMissingClearedAt } from "@/lib/notifications/query";
import { createClient } from "@/lib/supabase/server";

const notificationSchema = z.object({
  id: z.string().uuid(),
  notification_type: z.string(),
  title: z.string(),
  body: z.string(),
  read_at: z.string().nullable(),
  created_at: z.string(),
  created_by: z.string().uuid().nullable(),
});

export type NotificationItem = z.infer<typeof notificationSchema>;

export async function getNotifications(
  userId: string,
  page: number,
  pageSize: number,
): Promise<
  | { ok: true; notifications: NotificationItem[]; count: number; unread: number }
  | { ok: false }
> {
  const supabase = await createClient();
  const from = (page - 1) * pageSize;
  const load = (hideCleared: boolean) => {
    let list = supabase
      .from("notifications")
      .select("id, notification_type, title, body, read_at, created_at, created_by", {
        count: "exact",
      })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(from, from + pageSize - 1);
    let unread = supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("read_at", null);
    if (hideCleared) {
      list = list.is("cleared_at", null);
      unread = unread.is("cleared_at", null);
    }
    return Promise.all([list, unread]);
  };

  let [list, unread] = await load(true);
  if (isMissingClearedAt(list.error) || isMissingClearedAt(unread.error)) {
    [list, unread] = await load(false);
  }

  if (list.error || unread.error) {
    console.error(
      "Notification query failed.",
      list.error?.code ?? unread.error?.code ?? "unknown",
    );
    return { ok: false };
  }

  const parsed = notificationSchema.array().safeParse(list.data ?? []);
  if (!parsed.success) {
    console.error("Notification query returned invalid data.");
    return { ok: false };
  }

  return {
    ok: true,
    notifications: parsed.data,
    count: list.count ?? 0,
    unread: unread.count ?? 0,
  };
}

export async function countUnreadNotifications(userId: string): Promise<number> {
  const supabase = await createClient();
  const filtered = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null)
    .is("cleared_at", null);
  if (!filtered.error) return filtered.count ?? 0;
  if (!isMissingClearedAt(filtered.error)) return 0;
  const fallback = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (fallback.error) return 0;
  return fallback.count ?? 0;
}
