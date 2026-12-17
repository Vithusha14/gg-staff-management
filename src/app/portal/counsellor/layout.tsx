import type { ReactNode } from "react";
import { PositionPortalShell } from "@/components/portal/position-portal-shell";
import { requirePosition } from "@/lib/positions/access";
import { isPositionCode } from "@/lib/positions/catalog";

export const instant = false;

export default async function Layout({ children }: { children: ReactNode }) {
  const profile = await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  const positionCode =
    isPositionCode(profile.positionCode) &&
    (profile.positionCode === "student_counsellor" ||
      profile.positionCode === "jr_counsellor_tiktok")
      ? profile.positionCode
      : "student_counsellor";

  return (
    <PositionPortalShell profile={profile} positionCode={positionCode}>
      {children}
    </PositionPortalShell>
  );
}
