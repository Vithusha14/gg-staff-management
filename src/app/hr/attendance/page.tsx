import type { Metadata } from "next";
import { AttendanceCenter } from "@/components/attendance/attendance-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Attendance | Global Guidance" };

export default async function HrAttendancePage() {
  const profile = await requireRole("hr_manager");
  return <AttendanceCenter role={profile.role} userId={profile.id} />;
}
