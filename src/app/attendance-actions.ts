"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { colomboDate } from "@/lib/attendance/today";

export type AttendanceActionState = {
  status?: "success" | "error";
  message?: string;
};

const recordIdSchema = z.object({ id: z.string().uuid() });

function refreshAttendance() {
  revalidatePath("/staff", "layout");
  revalidatePath("/hr/attendance");
  revalidatePath("/hr/dashboard");
  revalidatePath("/admin/attendance");
}

export async function checkInAction(
  _previousState: AttendanceActionState,
  _formData: FormData,
): Promise<AttendanceActionState> {
  void _previousState;
  void _formData;
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const supabase = await createClient();
  const workDate = colomboDate();

  const existing = await supabase
    .from("attendance")
    .select("id, check_out_at")
    .eq("employee_id", profile.id)
    .eq("work_date", workDate)
    .maybeSingle();

  if (existing.error) {
    console.error("Attendance lookup failed.", existing.error.code ?? "unknown");
    return { status: "error", message: "Check-in could not be recorded. Please try again." };
  }
  if (existing.data) {
    refreshAttendance();
    return {
      status: "error",
      message: existing.data.check_out_at
        ? "You have already checked out for today. You can check in again on the next working day."
        : "You are already checked in.",
    };
  }

  const { error } = await supabase
    .from("attendance")
    .insert({ employee_id: profile.id, work_date: workDate });

  if (error) {
    console.error("Attendance check-in failed.", {
      code: error.code,
      message: error.message,
    });
    if (error.code === "23505") refreshAttendance();
    const denied =
      error.code === "42501" ||
      /permission|policy|not authorized|only staff/i.test(error.message ?? "");
    return {
      status: "error",
      message:
        error.code === "23505"
          ? "You already have an attendance record for today."
          : denied
            ? "Check-in is blocked by attendance permissions. Ask Admin to apply the latest database migration, then try again."
            : "Check-in could not be recorded. Please try again.",
    };
  }

  refreshAttendance();
  return { status: "success", message: "Check-in recorded." };
}

export async function checkOutAction(
  _previousState: AttendanceActionState,
  formData: FormData,
): Promise<AttendanceActionState> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  const parsed = recordIdSchema.safeParse({ id: formData.get("id") });
  if (!parsed.success) {
    return { status: "error", message: "Invalid attendance record." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attendance")
    .update({ check_out_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .eq("employee_id", profile.id)
    .is("check_out_at", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Attendance check-out failed.", error?.code ?? "attendance_not_updated");
    refreshAttendance();
    return {
      status: "error",
      message: error
        ? "Check-out could not be recorded. Please try again."
        : "This attendance session is already checked out.",
    };
  }

  refreshAttendance();
  return { status: "success", message: "Check-out recorded." };
}