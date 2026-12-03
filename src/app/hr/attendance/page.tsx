import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/dashboard/placeholder-page";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "HR Attendance | Global Guidance" };

export default async function HrAttendancePage() {
  await requireRole("hr_manager");
  return (
    <PlaceholderPage
      title="Attendance management"
      description="HR attendance review and correction workflows are not implemented yet."
    />
  );
}
