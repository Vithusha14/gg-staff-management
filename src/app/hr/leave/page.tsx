import type { Metadata } from "next";
import { LeaveCenter } from "@/components/leave/leave-center";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "HR Leave Review | Global Guidance" };

export default async function HrLeavePage() {
  const profile = await requireRole("hr_manager");
  return <LeaveCenter role={profile.role} userId={profile.id} />;
}
