"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { isMissingClearedAt } from "@/lib/notifications/query";
import { createClient } from "@/lib/supabase/server";

export type NotificationActionState = {
  status?: "success" | "error";
  message?: string;
};

const notificationIdSchema = z.object({
  id: z.string().uuid(),
});

function refreshNotificationViews() {
  revalidatePath("/", "layout");
}

async function markOwnNotificationRead(id: string, userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("read_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Mark notification read failed.", error.code ?? "unknown");
    return { ok: false as const };
  }

  return { ok: true as const, updated: Boolean(data) };
}

export async function markNotificationRead(id: string): Promise<NotificationActionState> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff", "student"]);
  const parsed = notificationIdSchema.safeParse({ id });
  if (!parsed.success) {
    return { status: "error", message: "Invalid notification." };
  }

  const result = await markOwnNotificationRead(parsed.data.id, actor.id);
  if (!result.ok) {
    return {
      status: "error",
      message: "This notification could not be updated. Refresh and try again.",
    };
  }

  refreshNotificationViews();
  return { status: "success", message: "Marked as read." };
}

export async function markNotificationReadAction(
  _previousState: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  return markNotificationRead(String(formData.get("id") ?? ""));
}

export async function clearAllNotifications(): Promise<NotificationActionState> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff", "student"]);
  const supabase = await createClient();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("notifications")
    .update({ cleared_at: now, read_at: now })
    .eq("user_id", actor.id)
    .is("cleared_at", null);

  if (error) {
    console.error("Clear notifications failed.", error.code ?? "unknown");
    if (isMissingClearedAt(error)) {
      return {
        status: "error",
        message: "Run supabase/migrations/20261230170000_notifications_clear.sql, then try again.",
      };
    }
    return {
      status: "error",
      message: "Notifications could not be cleared. Refresh and try again.",
    };
  }

  refreshNotificationViews();
  return { status: "success", message: "Notifications cleared." };
}
