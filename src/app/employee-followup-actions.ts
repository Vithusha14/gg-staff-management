"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type EmployeeFollowupActionState = {
  status?: "success" | "error";
  message?: string;
};

const recordId = z.string().uuid();

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function refreshFollowups() {
  revalidatePath("/hr/performance");
  revalidatePath("/admin/staff/performance");
  revalidatePath("/staff/follow-ups");
  revalidatePath("/staff/notifications");
  revalidatePath("/staff", "layout");
}

function formatReminder(reminderAt: string | null | undefined) {
  if (!reminderAt) return null;
  try {
    return new Date(reminderAt).toLocaleString("en-LK", { timeZone: "Asia/Colombo" });
  } catch {
    return reminderAt;
  }
}

async function notifyStaffFollowup(opts: {
  actor: AuthenticatedProfile;
  employeeId: string;
  category: string;
  discussionNotes?: string | null;
  actionItems?: string | null;
  reminderAt?: string | null;
  status?: string | null;
  kind: "created" | "updated";
}) {
  const authorLabel = opts.actor.role === "admin" ? "Admin" : "HR";
  const reminderLabel = formatReminder(opts.reminderAt);
  const title =
    opts.kind === "created"
      ? `${authorLabel} scheduled a follow-up: ${opts.category.replace(/_/g, " ")}`
      : `${authorLabel} updated your follow-up: ${opts.category.replace(/_/g, " ")}`;
  const body = [
    opts.kind === "created"
      ? `${authorLabel} recorded a staff follow-up for you.`
      : `${authorLabel} updated your follow-up status to ${String(opts.status ?? "").replace(/_/g, " ") || "updated"}.`,
    opts.discussionNotes?.trim() ? opts.discussionNotes.trim().slice(0, 280) : null,
    opts.actionItems?.trim() ? `Action items: ${opts.actionItems.trim().slice(0, 160)}` : null,
    reminderLabel ? `Reminder / schedule: ${reminderLabel}` : null,
    "Open My Follow-up → HR/Admin follow-ups: /staff/follow-ups?view=staff",
  ]
    .filter(Boolean)
    .join("\n");

  const payload = {
    user_id: opts.employeeId,
    created_by: opts.actor.id,
    notification_type: "employee_followup",
    title,
    body,
  };

  const adminClient = createAdminClient();
  if (adminClient) {
    const { error } = await adminClient.from("notifications").insert(payload);
    if (!error) return true;
    console.error("Employee follow-up notification (admin client) failed.", error.message);
  }

  // Fallback: HR/Admin insert via RLS policy notifications_insert_hr_manager
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").insert(payload);
  if (error) {
    console.error("Employee follow-up notification (user client) failed.", error.message);
    return false;
  }
  return true;
}

export async function createEmployeeFollowupAction(
  _previousState: EmployeeFollowupActionState,
  formData: FormData,
): Promise<EmployeeFollowupActionState> {
  const actor = await requireAnyRole(["admin", "hr_manager"]);
  const parsed = z
    .object({
      employee_id: recordId,
      category: z.enum(["performance", "attendance", "conduct", "support", "other"]),
      discussion_notes: z.string().trim().min(1, "Enter discussion notes.").max(5000),
      action_items: z.string().trim().max(3000),
      reminder_at: z.string().trim().max(40),
    })
    .safeParse({
      employee_id: field(formData, "employee_id"),
      category: field(formData, "category"),
      discussion_notes: field(formData, "discussion_notes"),
      action_items: field(formData, "action_items"),
      reminder_at: field(formData, "reminder_at"),
    });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Review the follow-up details.",
    };
  }

  let reminderAt: string | null = null;
  if (parsed.data.reminder_at) {
    const date = new Date(parsed.data.reminder_at);
    if (Number.isNaN(date.getTime())) {
      return { status: "error", message: "Enter a valid reminder date." };
    }
    reminderAt = date.toISOString();
  }

  const supabase = await createClient();
  const { data: employee, error: employeeError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", parsed.data.employee_id)
    .eq("role", "staff")
    .eq("employment_status", "active")
    .maybeSingle();

  if (employeeError || !employee) {
    console.error("Employee follow-up target validation failed.", employeeError?.code ?? "not_found");
    return { status: "error", message: "Choose an active staff member." };
  }

  const { data: created, error } = await supabase
    .from("employee_followups")
    .insert({
      employee_id: employee.id,
      author_id: actor.id,
      category: parsed.data.category,
      discussion_notes: parsed.data.discussion_notes,
      action_items: parsed.data.action_items || null,
      reminder_at: reminderAt,
    })
    .select("id")
    .single();

  if (error || !created) {
    console.error("Employee follow-up creation failed.", error?.code ?? "unknown");
    return { status: "error", message: "The follow-up could not be saved." };
  }

  const notified = await notifyStaffFollowup({
    actor,
    employeeId: employee.id,
    category: parsed.data.category,
    discussionNotes: parsed.data.discussion_notes,
    actionItems: parsed.data.action_items,
    reminderAt,
    kind: "created",
  });

  refreshFollowups();
  return {
    status: "success",
    message: notified
      ? "Employee follow-up recorded. Staff was notified and it appears on My Follow-up → HR/Admin follow-ups."
      : "Employee follow-up recorded, but the staff notification could not be sent. Confirm notification policies / service role key.",
  };
}

export async function updateEmployeeFollowupStatusAction(
  _previousState: EmployeeFollowupActionState,
  formData: FormData,
): Promise<EmployeeFollowupActionState> {
  const actor = await requireAnyRole(["admin", "hr_manager"]);
  const parsed = z
    .object({
      id: recordId,
      status: z.enum(["open", "in_progress", "completed", "cancelled"]),
    })
    .safeParse({
      id: field(formData, "id"),
      status: field(formData, "status"),
    });

  if (!parsed.success) {
    return { status: "error", message: "Invalid follow-up update." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employee_followups")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id)
    .select("id, employee_id, category, discussion_notes, action_items, reminder_at, status")
    .maybeSingle();

  if (error || !data) {
    console.error("Employee follow-up update failed.", error?.code ?? "not_updated");
    return { status: "error", message: "This follow-up could not be updated." };
  }

  const notified = await notifyStaffFollowup({
    actor,
    employeeId: data.employee_id,
    category: String(data.category ?? "follow-up"),
    discussionNotes: data.discussion_notes,
    actionItems: data.action_items,
    reminderAt: data.reminder_at,
    status: data.status,
    kind: "updated",
  });

  refreshFollowups();
  return {
    status: "success",
    message: notified
      ? "Follow-up status updated. Staff was notified."
      : "Follow-up status updated, but the staff notification could not be sent.",
  };
}
