import "server-only";

import { redirect } from "next/navigation";
import { requireAnyRole } from "@/lib/auth/server";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import {
  isPositionCode,
  type PositionCode,
} from "@/lib/positions/catalog";
import { getHomePath } from "@/lib/positions/paths";

export {
  getHomePath,
  commonModulePaths,
} from "@/lib/positions/paths";

export const PHASE2_POSITIONS = [
  "coo",
  "head_bd_visa",
  "head_admissions_hr",
] as const satisfies readonly PositionCode[];

export const PHASE3_POSITIONS = [
  "admissions_executive",
  "student_counsellor",
  "jr_counsellor_tiktok",
  "bd_executive",
  "marketing_social_lead",
  "comms_coordinator",
  "front_desk",
] as const satisfies readonly PositionCode[];

export const PHASE4_POSITIONS = ["software_engineer"] as const satisfies readonly PositionCode[];

export type Phase2Position = (typeof PHASE2_POSITIONS)[number];
export type Phase3Position = (typeof PHASE3_POSITIONS)[number];
export type Phase4Position = (typeof PHASE4_POSITIONS)[number];

export function isPhase2Position(code: string | null | undefined): code is Phase2Position {
  return Boolean(code && (PHASE2_POSITIONS as readonly string[]).includes(code));
}

export function isPhase3Position(code: string | null | undefined): code is Phase3Position {
  return Boolean(code && (PHASE3_POSITIONS as readonly string[]).includes(code));
}

export async function requirePosition(
  allowed: readonly PositionCode[],
): Promise<AuthenticatedProfile> {
  const profile = await requireAnyRole(["admin", "hr_manager", "staff"]);

  if (profile.role === "admin") {
    return profile;
  }

  if (
    !isPositionCode(profile.positionCode) ||
    !allowed.includes(profile.positionCode)
  ) {
    redirect(getHomePath(profile));
  }

  return profile;
}
