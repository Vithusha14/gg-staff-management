import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export default async function Layout({ children }: { children: ReactNode }) {
  const profile = await requirePosition(["software_engineer"]);
  return (
    <PositionPortalShell profile={profile} positionCode="software_engineer">
      {children}
    </PositionPortalShell>
  );
}
