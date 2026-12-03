import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "HR Leave Review | Global Guidance" };

export default async function HrLeavePage() {
  await requireRole("hr_manager");
  return (
    <PlaceholderPage
      title="Leave review"
      description="The database contains a staged HR/Admin leave workflow. HR review actions are not implemented yet."
    />
  );
}
