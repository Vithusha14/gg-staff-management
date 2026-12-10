"use server";

import { requireAnyRole } from "@/lib/auth/server";
import { dispatchDueReminders } from "@/lib/reminders/dispatch";
import type { DueAlert } from "@/lib/reminders/types";

export async function tickRemindersAction(): Promise<
  { ok: true; dueForUser: DueAlert[] } | { ok: false; message: string }
> {
  const profile = await requireAnyRole(["staff", "hr_manager", "admin"]);
  return dispatchDueReminders({ userId: profile.id, role: profile.role });
}
