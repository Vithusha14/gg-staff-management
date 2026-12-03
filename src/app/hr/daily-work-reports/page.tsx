import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Daily Work Reports | Global Guidance" };

export default async function HrDailyWorkReportsPage() {
  await requireRole("hr_manager");
  return (
    <PlaceholderPage
      title="Daily work reports"
      description="HR review and approval of employee work reports are not implemented yet."
    />
  );
}
