import type { ReactNode } from "react";
import { RoleDashboardShell } from "@/components/dashboard/role-dashboard-shell";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function HrLayout({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requireRole("hr_manager");

  return (
    <RoleDashboardShell profile={profile}>{children}</RoleDashboardShell>
  );
}
