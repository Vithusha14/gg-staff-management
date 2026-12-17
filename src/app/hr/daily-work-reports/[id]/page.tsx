import type { Metadata } from "next";
import { DailyReportDetail } from "@/components/work-reports/daily-report-detail";

export const instant = false;

export const metadata: Metadata = { title: "Daily Work Report | Global Guidance" };

export default async function HrDailyReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DailyReportDetail id={id} role="hr_manager" />;
}
