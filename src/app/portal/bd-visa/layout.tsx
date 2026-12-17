import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export default async function BdVisaPortalLayout({ children }: { children: ReactNode }) {
  const profile = await requirePosition(["head_bd_visa"]);
  return (
    <PositionPortalShell profile={profile} positionCode="head_bd_visa">
      {children}
    </PositionPortalShell>
  );
}
