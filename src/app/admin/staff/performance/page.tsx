import { EmployeeFollowupsCenter } from "@/components/performance/employee-followups-center";
import { requireRole } from "@/lib/auth/server";

export default async function StaffPerformancePage() {
  await requireRole("admin");
  return <EmployeeFollowupsCenter role="admin" />;
}
