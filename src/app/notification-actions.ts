"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type NotificationActionState = {
  status?: "success" | "error";
  message?: string;
};

const notificationIdSchema = z.object({
  id: z.string().uuid(),
});

export async function markNotificationReadAction(
  _previousState: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = notificationIdSchema.safeParse({ id: formData.get("id") });

  if (!parsed.success) {
    return { status: "error", message: "Invalid notification." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .eq("user_id", actor.id)
    .is("read_at", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error(
      "Mark notification read failed.",
      error?.code ?? "notification_not_updated",
    );
    return {
      status: "error",
      message: "This notification could not be updated. Refresh and try again.",
    };
  }

  const routePrefix =
    actor.role === "hr_manager" ? "hr" : actor.role === "admin" ? "admin" : "staff";
  revalidatePath(`/${routePrefix}/notifications`);
  revalidatePath(`/${routePrefix}/dashboard`);

  return { status: "success", message: "Marked as read." };
}
