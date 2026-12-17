import { ReportsCenter } from "@/components/reports/reports-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  return <ReportsCenter role="admin" searchParams={searchParams} />;
}
