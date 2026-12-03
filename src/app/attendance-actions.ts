"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type AttendanceActionState = {
  status?: "success" | "error";
  message?: string;
};

const recordIdSchema = z.object({ id: z.string().uuid() });

export async function checkInAction(
  _previousState: AttendanceActionState,
  _formData: FormData,
): Promise<AttendanceActionState> {
  void _previousState;
  void _formData;
  const profile = await requireRole("staff");
  const supabase = await createClient();
  const { error } = await supabase
    .from("attendance")
    .insert({ employee_id: profile.id });

  if (error) {
    console.error("Attendance check-in failed.", error.code ?? "unknown");
    return {
      status: "error",
      message:
        error.code === "23505"
          ? "You already have an attendance record for today."
          : "Check-in could not be recorded. Please try again.",
    };
  }

  revalidatePath("/staff/attendance");
  revalidatePath("/staff/dashboard");
  return { status: "success", message: "Check-in recorded." };
}

export async function checkOutAction(
  _previousState: AttendanceActionState,
  formData: FormData,
): Promise<AttendanceActionState> {
  const profile = await requireRole("staff");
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
    console.error(
      "Attendance check-out failed.",
      error?.code ?? "attendance_not_updated",
    );
    return {
      status: "error",
      message: "Check-out could not be recorded. Refresh and try again.",
    };
  }

  revalidatePath("/staff/attendance");
  revalidatePath("/staff/dashboard");
  return { status: "success", message: "Check-out recorded." };
}
