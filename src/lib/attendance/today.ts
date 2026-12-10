import { createClient } from "@/lib/supabase/server";
import { TIMEZONE } from "@/app/staff/dashboard/daily-config";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type AttendanceState = "not_checked_in" | "checked_in" | "checked_out";

export type TodayAttendance = {
  state: AttendanceState;
  id: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  workDate: string;
  loadFailed: boolean;
};

export function colomboDate(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: TIMEZONE });
}

export function colomboClock(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Attendance state is always derived from today's database row (Colombo date). */
export async function getTodayAttendance(
  supabase: Supabase,
  userId: string,
): Promise<TodayAttendance> {
  const workDate = colomboDate();
  const { data, error } = await supabase
    .from("attendance")
    .select("id, check_in_at, check_out_at")
    .eq("employee_id", userId)
    .eq("work_date", workDate)
    .maybeSingle();

  if (error) {
    console.error("Attendance state could not be loaded.", error.code ?? "unknown");
    return { state: "not_checked_in", id: null, checkInAt: null, checkOutAt: null, workDate, loadFailed: true };
  }
  if (!data) {
    return { state: "not_checked_in", id: null, checkInAt: null, checkOutAt: null, workDate, loadFailed: false };
  }
  return {
    state: data.check_out_at ? "checked_out" : "checked_in",
    id: String(data.id),
    checkInAt: data.check_in_at ? String(data.check_in_at) : null,
    checkOutAt: data.check_out_at ? String(data.check_out_at) : null,
    workDate,
    loadFailed: false,
  };
}