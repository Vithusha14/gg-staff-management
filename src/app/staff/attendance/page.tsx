import { AttendanceCenter } from "@/components/attendance/attendance-center";
import { requireRole } from "@/lib/auth/server";

export default async function StaffAttendancePage() {
  const profile = await requireRole("staff");
  return <AttendanceCenter role={profile.role} userId={profile.id} />;
}
