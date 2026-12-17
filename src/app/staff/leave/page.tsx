import { LeaveCenter } from "@/components/leave/leave-center";
import { requireEmployee } from "@/lib/auth/server";

export const instant = false;

export default async function StaffLeavePage() {
  const profile = await requireEmployee();
  return <LeaveCenter role="staff" userId={profile.id} />;
}
