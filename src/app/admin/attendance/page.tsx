import { AttendanceCenter } from "@/components/attendance/attendance-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function AdminAttendancePage() {
  const profile = await requireRole("admin");
  return <AttendanceCenter role={profile.role} userId={profile.id} />;
}
