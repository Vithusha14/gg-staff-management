import type { Metadata } from "next";
import { EmployeeFollowupsCenter } from "@/components/performance/employee-followups-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Performance | Global Guidance" };

export default async function HrPerformancePage() {
  await requireRole("hr_manager");
  return <EmployeeFollowupsCenter role="hr_manager" />;
}
