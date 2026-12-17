import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export default async function AdmissionsHrPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requirePosition(["head_admissions_hr"]);
  return (
    <PositionPortalShell profile={profile} positionCode="head_admissions_hr">
      {children}
    </PositionPortalShell>
  );
}
