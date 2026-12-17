// src/app/staff/attendance/page.tsx
// Attendance now lives inside the dashboard. Keep this route so old links
// and the sidebar item "My Attendance" still work.
import { redirect } from "next/navigation";

export const instant = false;

export default function StaffAttendancePage() {
  redirect("/staff/dashboard?tab=history");
}
