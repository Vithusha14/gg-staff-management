"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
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

  const { error } = await supabase.from("employee_followups").insert({
    employee_id: employee.id,
    author_id: actor.id,
    category: parsed.data.category,
    discussion_notes: parsed.data.discussion_notes,
    action_items: parsed.data.action_items || null,
    reminder_at: reminderAt,
  });

  if (error) {
    console.error("Employee follow-up creation failed.", error.code ?? "unknown");
    return { status: "error", message: "The follow-up could not be saved." };
  }

  refreshFollowups();
  return { status: "success", message: "Employee follow-up recorded." };
}

export async function updateEmployeeFollowupStatusAction(
  _previousState: EmployeeFollowupActionState,
  formData: FormData,
): Promise<EmployeeFollowupActionState> {
  await requireAnyRole(["admin", "hr_manager"]);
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
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Employee follow-up update failed.", error?.code ?? "not_updated");
    return { status: "error", message: "This follow-up could not be updated." };
  }

  refreshFollowups();
  return { status: "success", message: "Follow-up status updated." };
}
