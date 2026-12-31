"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type LeaveActionState = {
  status?: "success" | "error";
  message?: string;
};

const validDate = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}, "Choose a valid date.");
const leaveType = z.enum([
  "annual",
  "sick",
  "personal",
  "maternity",
  "paternity",
  "other",
]);
const leaveId = z.string().uuid();

function readFormValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function revalidateLeave() {
  revalidatePath("/staff/leave");
  revalidatePath("/hr/leave");
  revalidatePath("/admin/leave");
  revalidatePath("/admin/notifications");
  revalidatePath("/hr/notifications");
  revalidatePath("/staff/notifications");
}

export async function createLeaveRequestAction(
  _previousState: LeaveActionState,
  formData: FormData,
): Promise<LeaveActionState> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const parsed = z
    .object({
      leave_type: leaveType,
      start_date: validDate,
      end_date: validDate,
      reason: z.string().trim().min(1, "Enter a reason.").max(2000),
    })
    .refine((value) => value.end_date >= value.start_date, {
      path: ["end_date"],
      message: "The end date must be on or after the start date.",
    })
    .safeParse({
      leave_type: readFormValue(formData, "leave_type"),
      start_date: readFormValue(formData, "start_date"),
      end_date: readFormValue(formData, "end_date"),
      reason: readFormValue(formData, "reason"),
    });

  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Review the request details." };
  }

  const supabase = await createClient();
  // Managers (COO, Head of BD & Visa, Head of Admissions/HR) cannot review their own request:
  // it goes straight to Admin, recorded as a self-submitted HR stage.
  const isManager = profile.role === "hr_manager";
  const { error } = await supabase.from("leave_requests").insert({
    employee_id: profile.id,
    leave_type: parsed.data.leave_type,
    start_date: parsed.data.start_date,
    end_date: parsed.data.end_date,
    reason: parsed.data.reason,
    ...(isManager
      ? {
          status: "pending_admin",
          hr_recommendation: "approve",
          hr_reviewed_by: profile.id,
          hr_reviewed_at: new Date().toISOString(),
          hr_review_note: "Submitted by a manager; routed directly to Admin.",
        }
      : { status: "pending_hr" }),
  });

  if (error) {
    console.error("Leave request creation failed.", error.code ?? "unknown");
    return { status: "error", message: "The leave request could not be submitted." };
  }

  revalidateLeave();
  return {
    status: "success",
    message: isManager
      ? "Leave request submitted for Admin review."
      : "Leave request submitted. Admin can accept it, and HR can recommend first.",
  };
}

export async function cancelLeaveRequestAction(
  _previousState: LeaveActionState,
  formData: FormData,
): Promise<LeaveActionState> {
  const profile = await requireRole("staff");
  const id = leaveId.safeParse(readFormValue(formData, "id"));
  if (!id.success) {
    return { status: "error", message: "Invalid leave request." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .update({ status: "cancelled" })
    .eq("id", id.data)
    .eq("employee_id", profile.id)
    .eq("status", "pending_hr")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Leave cancellation failed.", error?.code ?? "not_updated");
    return { status: "error", message: "This request could not be cancelled." };
  }

  revalidateLeave();
  return { status: "success", message: "Leave request cancelled." };
}

export async function reviewLeaveRequestAction(
  _previousState: LeaveActionState,
  formData: FormData,
): Promise<LeaveActionState> {
  await requireRole("hr_manager");
  const parsed = z
    .object({
      id: leaveId,
      recommendation: z.enum(["approve", "reject"]),
      note: z.string().trim().max(2000),
    })
    .safeParse({
      id: readFormValue(formData, "id"),
      recommendation: readFormValue(formData, "recommendation"),
      note: readFormValue(formData, "note"),
    });

  if (!parsed.success) {
    return { status: "error", message: "Invalid HR review details." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .update({
      hr_recommendation: parsed.data.recommendation,
      hr_review_note: parsed.data.note || null,
    })
    .eq("id", parsed.data.id)
    .eq("status", "pending_hr")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("HR leave review failed.", error?.code ?? "not_updated");
    return { status: "error", message: "This request could not be reviewed." };
  }

  revalidateLeave();
  return { status: "success", message: "Recommendation sent to Admin." };
}

export async function decideLeaveRequestAction(
  _previousState: LeaveActionState,
  formData: FormData,
): Promise<LeaveActionState> {
  await requireRole("admin");
  const parsed = z
    .object({
      id: leaveId,
      decision: z.enum(["approved", "rejected"]),
      note: z.string().trim().max(2000),
    })
    .safeParse({
      id: readFormValue(formData, "id"),
      decision: readFormValue(formData, "decision"),
      note: readFormValue(formData, "note"),
    });

  if (!parsed.success) {
    return { status: "error", message: "Invalid decision details." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .update({
      admin_decision: parsed.data.decision,
      admin_decision_note: parsed.data.note || null,
    })
    .eq("id", parsed.data.id)
    .in("status", ["pending_hr", "pending_admin"])
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Admin leave decision failed.", error?.code ?? "not_updated");
    return { status: "error", message: "This request could not be decided." };
  }

  revalidateLeave();
  return { status: "success", message: "Leave request decision saved." };
}
