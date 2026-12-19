"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

export type PasswordRequestState = {
  status?: "success" | "error";
  message?: string;
};

const reasonSchema = z.string().trim().max(500, "Use a shorter reason.").optional();

export async function submitPasswordChangeRequestAction(
  _previous: PasswordRequestState,
  formData: FormData,
): Promise<PasswordRequestState> {
  if (await hasDelegationContext()) {
    return { status: "error", message: "Password requests are unavailable during impersonation." };
  }

  const actor = await requireAnyRole(["staff", "hr_manager"]);
  const parsedReason = reasonSchema.safeParse(String(formData.get("reason") ?? ""));
  if (!parsedReason.success) {
    return { status: "error", message: parsedReason.error.issues[0]?.message ?? "Review the reason." };
  }

  const supabase = await createClient();
  const { data: existing, error: existingError } = await supabase
    .from("password_change_requests")
    .select("id")
    .eq("employee_id", actor.id)
    .eq("status", "pending")
    .maybeSingle();

  if (existingError) {
    console.error("Password request lookup failed.", existingError.code ?? "unknown");
    return {
      status: "error",
      message: "Password requests are unavailable until the Admin password migration is applied.",
    };
  }
  if (existing) {
    return { status: "error", message: "You already have a pending password change request." };
  }

  const { error } = await supabase.from("password_change_requests").insert({
    employee_id: actor.id,
    reason: parsedReason.data || null,
    status: "pending",
  });

  if (error) {
    console.error("Password request insert failed.", error.code ?? "unknown");
    if (error.code === "23505") {
      return { status: "error", message: "You already have a pending password change request." };
    }
    return { status: "error", message: "The password change request could not be submitted." };
  }

  revalidatePath("/staff/profile");
  revalidatePath("/hr/profile");
  revalidatePath("/admin/staff/password-requests");
  revalidatePath("/admin/notifications");
  revalidatePath("/admin/dashboard");
  return { status: "success", message: "Your password change request was sent to Admin." };
}

export async function rejectPasswordChangeRequestAction(
  _previous: PasswordRequestState,
  formData: FormData,
): Promise<PasswordRequestState> {
  if (await hasDelegationContext()) {
    return { status: "error", message: "Password administration is unavailable during impersonation." };
  }
  const admin = await requireRole("admin");
  const id = String(formData.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) {
    return { status: "error", message: "Invalid password request." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("password_change_requests")
    .update({
      status: "rejected",
      handled_by: admin.id,
      handled_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "pending")
    .select("employee_id")
    .maybeSingle();

  if (error || !data) {
    console.error("Password request rejection failed.", error?.code ?? "unknown");
    return { status: "error", message: "The password request could not be rejected." };
  }

  const adminClient = createAdminClient();
  if (adminClient) {
    await adminClient.from("notifications").insert({
      user_id: data.employee_id,
      created_by: admin.id,
      notification_type: "password_change_request",
      title: "Password change request rejected",
      body: "Admin rejected your password change request. Contact Admin if you still need help signing in.",
    });
  }

  revalidatePath("/admin/staff/password-requests");
  revalidatePath(`/admin/staff/password-requests/${id}`);
  revalidatePath("/staff/profile");
  revalidatePath("/hr/profile");
  revalidatePath("/staff/notifications");
  revalidatePath("/hr/notifications");
  return { status: "success", message: "Password change request rejected." };
}

export async function completePendingPasswordRequests(input: {
  employeeId: string;
  adminId: string;
}) {
  const adminClient = createAdminClient();
  if (!adminClient) return;

  const completedAt = new Date().toISOString();
  const { data, error } = await adminClient
    .from("password_change_requests")
    .update({
      status: "approved",
      handled_by: input.adminId,
      handled_at: completedAt,
      completed_at: completedAt,
    })
    .eq("employee_id", input.employeeId)
    .eq("status", "pending")
    .select("id");

  if (error) {
    console.error("Password request completion failed.", error.code ?? "unknown");
  }

  await adminClient.from("notifications").insert({
    user_id: input.employeeId,
    created_by: input.adminId,
    notification_type: "password_change_request",
    title: "New password available",
    body: data?.length
      ? "Admin approved your password change request. Use the new password Admin gives you privately."
      : "Admin updated your login password. Use the new password Admin gives you privately.",
  });
}
