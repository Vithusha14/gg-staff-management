import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "HR Task Monitoring | Global Guidance" };

export default async function HrTasksPage() {
  await requireRole("hr_manager");
  return (
    <PlaceholderPage
      title="Task monitoring"
      description="HR task creation, assignment, and review workflows are not implemented yet."
    />
  );
}
