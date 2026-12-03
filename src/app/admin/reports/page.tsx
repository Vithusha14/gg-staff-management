import { ReportsCenter } from "@/components/reports/reports-center";
import { requireRole } from "@/lib/auth/server";

export default async function AdminReportsPage() {
  await requireRole("admin");
  return <ReportsCenter role="admin" />;
}
