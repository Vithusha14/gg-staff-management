import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";
import type { PositionCode } from "@/lib/positions/catalog";

export function createPortalLayout(
  positionCode: PositionCode,
  allowed: readonly PositionCode[] = [positionCode],
) {
  return async function PortalLayout({ children }: { children: ReactNode }) {
    const profile = await requirePosition(allowed);
    return (
      <PositionPortalShell profile={profile} positionCode={positionCode}>
        {children}
      </PositionPortalShell>
    );
  };
}
