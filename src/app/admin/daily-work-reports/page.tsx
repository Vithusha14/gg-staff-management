import type { Metadata } from "next";
import DailyReportsPage from "@/app/hr/daily-work-reports/daily-reports";

export const instant = false;

export const metadata: Metadata = { title: "Daily Work Reports | Global Guidance" };

export default async function AdminDailyWorkReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; status?: string; staff?: string; period?: string }>;
}) {
  return <DailyReportsPage searchParams={searchParams} role="admin" />;
}
