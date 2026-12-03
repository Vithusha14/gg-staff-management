import { WorkReportCenter } from "@/components/work-reports/work-report-center";
import { requireRole } from "@/lib/auth/server";

export default async function StaffWorkReportsPage() {
  const profile = await requireRole("staff");
  return <WorkReportCenter role="staff" userId={profile.id} />;
}
