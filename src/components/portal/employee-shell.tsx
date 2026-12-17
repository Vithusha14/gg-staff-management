import type { ReactNode } from "react";
import { RoleDashboardShell } from "@/components/dashboard/role-dashboard-shell";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { isPositionCode } from "@/lib/positions/catalog";
import { usesExistingStaffPortal } from "@/lib/positions/paths";

/**
 * One portal shell per employee. Staff and HR common pages (`/staff/*`, `/hr/*`) render inside the
 * employee's own position portal (sidebar, header, breadcrumbs) instead of the generic role shell.
 * The Founder & CEO (Admin), Student Counsellors, and employees without a position keep the
 * standard role shell. Student Counsellor is assigned the existing Staff Portal.
 */
export function EmployeeShell({
  profile,
  children,
}: {
  profile: AuthenticatedProfile;
  children: ReactNode;
}) {
  if (
    profile.role !== "admin" &&
    isPositionCode(profile.positionCode) &&
    profile.positionCode !== "founder_ceo" &&
    !usesExistingStaffPortal(profile.positionCode)
  ) {
    return (
      <PositionPortalShell profile={profile} positionCode={profile.positionCode}>
        {children}
      </PositionPortalShell>
    );
  }
  return <RoleDashboardShell profile={profile}>{children}</RoleDashboardShell>;
}
