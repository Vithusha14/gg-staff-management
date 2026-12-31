"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { isMissingAdminCalendar } from "@/lib/planner/admin-calendar";
import {
  ADMIN_CALENDAR_KINDS,
  colomboDateTimeIso,
} from "@/lib/planner/admin-calendar-shared";
import { createClient } from "@/lib/supabase/server";

export type AdminCalendarActionState = {
  status?: "success" | "error";
  message?: string;
};

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.");
const timeSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), "Choose a valid time.");

function field(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function refreshAdminCalendar() {
  revalidatePath("/admin/planner");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/notifications");
}

function missingMessage(error: { message?: string; code?: string } | null) {
  if (isMissingAdminCalendar(error)) {
    return "Admin calendar table is not ready yet. Run the calendar SQL in Supabase, then refresh.";
  }
  return "The calendar item could not be saved. Try again.";
}

async function clearReminderDispatch(ownerId: string, itemId: string) {
  const supabase = await createClient();
  await supabase
    .from("reminder_dispatches")
    .delete()
    .eq("kind", "admin_calendar")
    .eq("source_id", itemId)
    .eq("user_id", ownerId);
}

export async function saveAdminCalendarItemAction(
  _previous: AdminCalendarActionState,
  formData: FormData,
): Promise<AdminCalendarActionState> {
  const admin = await requireRole("admin");
  const parsed = z
    .object({
      id: z.string().trim(),
      kind: z.enum(ADMIN_CALENDAR_KINDS),
      title: z.string().trim().min(1, "Enter a title.").max(160),
      notes: z.string().trim().max(4000),
      work_date: dateSchema,
      start_time: timeSchema,
    })
    .safeParse({
      id: field(formData, "id"),
      kind: field(formData, "kind") || "task",
      title: field(formData, "title"),
      notes: field(formData, "notes"),
      work_date: field(formData, "work_date"),
      start_time: field(formData, "start_time"),
    });

  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Review the calendar item." };
  }

  const startTime = parsed.data.start_time || null;
  const remindAt = colomboDateTimeIso(parsed.data.work_date, startTime);
  const supabase = await createClient();
  const payload = {
    kind: parsed.data.kind,
    title: parsed.data.title,
    notes: parsed.data.notes || null,
    work_date: parsed.data.work_date,
    start_time: startTime,
    remind_at: remindAt,
  };

  if (parsed.data.id) {
    const id = z.string().uuid().safeParse(parsed.data.id);
    if (!id.success) return { status: "error", message: "Choose a valid calendar item." };

    const { data, error } = await supabase
      .from("admin_calendar_items")
      .update(payload)
      .eq("id", id.data)
      .eq("owner_id", admin.id)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      console.error("Admin calendar update failed.", error?.code ?? "not_found");
      return { status: "error", message: missingMessage(error) };
    }

    await clearReminderDispatch(admin.id, id.data);
    refreshAdminCalendar();
    return { status: "success", message: "Calendar item updated." };
  }

  const { error } = await supabase.from("admin_calendar_items").insert({
    owner_id: admin.id,
    status: "open",
    ...payload,
  });

  if (error) {
    console.error("Admin calendar insert failed.", error.code ?? "unknown");
    return { status: "error", message: missingMessage(error) };
  }

  refreshAdminCalendar();
  return { status: "success", message: "Calendar item added." };
}

export async function setAdminCalendarItemStatusAction(
  itemId: string,
  status: "open" | "done",
): Promise<AdminCalendarActionState> {
  const admin = await requireRole("admin");
  const id = z.string().uuid().safeParse(itemId);
  if (!id.success) return { status: "error", message: "Choose a valid calendar item." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admin_calendar_items")
    .update({
      status,
      completed_at: status === "done" ? new Date().toISOString() : null,
    })
    .eq("id", id.data)
    .eq("owner_id", admin.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Admin calendar status failed.", error?.code ?? "not_found");
    return { status: "error", message: missingMessage(error) };
  }

  refreshAdminCalendar();
  return {
    status: "success",
    message: status === "done" ? "Marked done." : "Marked open again.",
  };
}

export async function deleteAdminCalendarItemAction(itemId: string): Promise<AdminCalendarActionState> {
  const admin = await requireRole("admin");
  const id = z.string().uuid().safeParse(itemId);
  if (!id.success) return { status: "error", message: "Choose a valid calendar item." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admin_calendar_items")
    .delete()
    .eq("id", id.data)
    .eq("owner_id", admin.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Admin calendar delete failed.", error?.code ?? "not_found");
    return { status: "error", message: missingMessage(error) };
  }

  await clearReminderDispatch(admin.id, id.data);
  refreshAdminCalendar();
  return { status: "success", message: "Calendar item removed." };
}
