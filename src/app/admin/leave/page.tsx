import { LeaveCenter } from "@/components/leave/leave-center";
import { requireRole } from "@/lib/auth/server";

export default async function AdminLeavePage() {
  const profile = await requireRole("admin");
  return <LeaveCenter role={profile.role} userId={profile.id} />;
}
