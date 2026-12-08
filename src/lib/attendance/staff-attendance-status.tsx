import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { colomboClock, getTodayAttendance } from "@/lib/attendance/today";
import { StaffAttendanceBar } from "./staff-attendance-bar";

export async function StaffAttendanceStatus() {
  const profile = await requireRole("staff");
  const supabase = await createClient();
  const today = await getTodayAttendance(supabase, profile.id);

  if (today.loadFailed || today.state === "checked_out") return null;

  return (
    <StaffAttendanceBar
      state={today.state}
      attendanceId={today.id}
      checkedInAt={today.checkInAt ? colomboClock(today.checkInAt) : null}
    />
  );
}