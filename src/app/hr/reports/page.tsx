import type { Metadata } from "next";
import { ReportsCenter } from "@/components/reports/reports-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Reports | Global Guidance" };

export default async function HrReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("hr_manager");
  return <ReportsCenter role="hr_manager" searchParams={searchParams} />;
}
