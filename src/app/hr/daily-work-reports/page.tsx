import type { Metadata } from "next";
import { WorkReportCenter } from "@/components/work-reports/work-report-center";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Daily Work Reports | Global Guidance" };

export default async function HrDailyWorkReportsPage() {
  const profile = await requireRole("hr_manager");
  return <WorkReportCenter role="hr_manager" userId={profile.id} />;
}
