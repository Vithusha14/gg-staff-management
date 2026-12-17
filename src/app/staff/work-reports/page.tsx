import { WorkReportCenter } from "@/components/work-reports/work-report-center";
import { requireEmployee } from "@/lib/auth/server";

export const instant = false;

export default async function StaffWorkReportsPage() {
  const profile = await requireEmployee();
  return <WorkReportCenter role="staff" userId={profile.id} />;
}
