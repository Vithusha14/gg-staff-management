import type { ReactNode } from "react";
import { connection } from "next/server";
import { RoleDashboardShell } from "@/components/dashboard/role-dashboard-shell";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await connection();
  const profile = await requireRole("admin");

  return (
    <RoleDashboardShell profile={profile}>{children}</RoleDashboardShell>
  );
}
