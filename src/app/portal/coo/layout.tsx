import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export default async function CooPortalLayout({ children }: { children: ReactNode }) {
  const profile = await requirePosition(["coo"]);
  return (
    <PositionPortalShell profile={profile} positionCode="coo">
      {children}
    </PositionPortalShell>
  );
}
