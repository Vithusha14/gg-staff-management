import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export default async function Layout({ children }: { children: ReactNode }) {
  const profile = await requirePosition(["comms_coordinator"]);
  return (
    <PositionPortalShell profile={profile} positionCode="comms_coordinator">
      {children}
    </PositionPortalShell>
  );
}
