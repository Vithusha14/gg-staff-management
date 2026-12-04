import { LeaveCenter } from "@/components/leave/leave-center";
import { requireRole } from "@/lib/auth/server";

export default async function StaffLeavePage() {
  const profile = await requireRole("staff");
  return <LeaveCenter role={profile.role} userId={profile.id} />;
}
