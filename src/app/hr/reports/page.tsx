import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "HR Reports | Global Guidance" };

export default async function HrReportsPage() {
  await requireRole("hr_manager");
  return (
    <PlaceholderPage
      title="HR reports"
      description="HR report generation and exports are not implemented yet."
    />
  );
}
