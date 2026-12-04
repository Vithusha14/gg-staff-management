import { AttendanceCenter } from "@/components/attendance/attendance-center";
import { requireRole } from "@/lib/auth/server";

export default async function AdminAttendancePage() {
  const profile = await requireRole("admin");
  return <AttendanceCenter role={profile.role} userId={profile.id} />;
}
