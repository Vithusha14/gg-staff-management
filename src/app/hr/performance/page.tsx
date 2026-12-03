import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "HR Performance | Global Guidance" };

export default async function HrPerformancePage() {
  await requireRole("hr_manager");
  return (
    <PlaceholderPage
      title="Performance management"
      description="Performance review workflows and scoring are not implemented. No unverified performance metrics are displayed."
    />
  );
}
