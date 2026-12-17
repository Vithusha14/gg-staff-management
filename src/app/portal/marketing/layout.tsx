import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

export default async function Layout({ children }: { children: ReactNode }) {
  const profile = await requirePosition(["marketing_social_lead","jr_counsellor_tiktok"]);
  return (
    <PositionPortalShell profile={profile} positionCode="marketing_social_lead">
      {children}
    </PositionPortalShell>
  );
}
