import "server-only";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createActorClient, createClient } from "@/lib/supabase/server";
import { hasDelegationCookie, readDelegationStatusForRequest } from "@/lib/supabase/impersonation";
import { isPositionCode } from "@/lib/positions/catalog";
import {
  APP_ROLES,
  EMPLOYMENT_STATUSES,
  getDashboardPath,
  type AppRole,
  type AuthenticatedProfile,
  type CurrentProfileResult,
} from "./types";

const profileSchema = z.object({
  role: z.enum(APP_ROLES),
  employment_status: z.enum(EMPLOYMENT_STATUSES),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  job_title: z.string().nullable(),
  position_code: z.string().nullable().optional(),
});

async function loadCurrentProfile(): Promise<CurrentProfileResult> {
  await connection();
  const actorClient = await createActorClient();
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await actorClient.auth.getUser();

  if (isAuthSessionMissingError(userError)) {
    return { status: "unauthenticated" };
  }

  if (userError) {
    console.error("Supabase user verification failed.", userError.code ?? "unknown");
    return { status: "error", reason: "auth" };
  }

  if (!user) {
    return { status: "unauthenticated" };
  }

  const delegation = await readDelegationStatusForRequest();
  if (!delegation.active && await hasDelegationCookie()) {
    return { status: "error", reason: "auth" };
  }
  const effectiveUserId = delegation.active && delegation.subjectId ? delegation.subjectId : user.id;
  let { data, error: profileError } = await supabase
    .from("profiles")
    .select("role, employment_status, first_name, last_name, job_title, position_code")
    .eq("id", effectiveUserId)
    .maybeSingle();

  // Pre-migration fallback if position_code column is not applied yet.
  if (profileError && /position_code|42703/i.test(profileError.message ?? "")) {
    const fallback = await supabase
      .from("profiles")
      .select("role, employment_status, first_name, last_name, job_title")
      .eq("id", effectiveUserId)
      .maybeSingle();
    data = fallback.data
      ? { ...fallback.data, position_code: null }
      : null;
    profileError = fallback.error;
  }

  if (profileError) {
    console.error("Supabase profile lookup failed.", profileError.code ?? "unknown");
    return { status: "error", reason: "profile" };
  }

  if (!data) {
    return { status: "unavailable", reason: "missing" };
  }

  const parsedProfile = profileSchema.safeParse(data);

  if (!parsedProfile.success) {
    console.error("Supabase profile contains an unsupported role or status.");
    return { status: "unavailable", reason: "invalid" };
  }

  const profile = parsedProfile.data;

  const isStudent = profile.role === "student";
  if (
    !isStudent &&
    profile.employment_status !== "active" &&
    profile.employment_status !== "on_leave"
  ) {
    return { status: "unavailable", reason: "ineligible" };
  }

  const fullName =
    [profile.first_name, profile.last_name]
      .filter((name): name is string => Boolean(name?.trim()))
      .join(" ") ||
    (delegation.active ? null : user.email) ||
    (isStudent ? "Student" : "Team member");

  const authenticatedProfile: AuthenticatedProfile = {
    id: effectiveUserId,
    email: delegation.active ? null : user.email ?? null,
    fullName,
    jobTitle: profile.job_title,
    positionCode: profile.position_code ?? null,
    role: profile.role,
    employmentStatus: profile.employment_status,
    mustChangePassword:
      delegation.active || profile.role === "staff" || profile.role === "hr_manager"
        ? false
        : user.app_metadata.require_password_change === true,
  };

  return { status: "authenticated", profile: authenticatedProfile };
}

export async function requireRole(role: AppRole): Promise<AuthenticatedProfile> {
  const result = await getCurrentProfile();

  if (result.status === "unauthenticated") {
    redirect("/login");
  }

  if (result.status === "error") {
    redirect("/login?reason=verification");
  }

  if (result.status === "unavailable") {
    redirect("/login?reason=account");
  }

  if (result.profile.mustChangePassword) {
    redirect("/auth/change-password");
  }

  if (result.profile.role !== role) {
    redirect(getDashboardPath(result.profile.role));
  }

  return result.profile;
}

export async function requireAnyRole(
  roles: readonly AppRole[],
): Promise<AuthenticatedProfile> {
  const result = await getCurrentProfile();

  if (result.status === "unauthenticated") {
    redirect("/login");
  }

  if (result.status === "error") {
    redirect("/login?reason=verification");
  }

  if (result.status === "unavailable") {
    redirect("/login?reason=account");
  }

  if (result.profile.mustChangePassword) {
    redirect("/auth/change-password");
  }

  if (!roles.includes(result.profile.role)) {
    redirect(getDashboardPath(result.profile.role));
  }

  return result.profile;
}

/**
 * Resolved once per request: layouts, pages and shells all call this, and every call used to repeat
 * the Supabase auth verification + profile lookup (several network round trips per navigation).
 */
/**
 * Resolved once per request: layouts, pages and shells all call this, and every call used to repeat
 * the Supabase auth verification + profile lookup (several network round trips per navigation).
 */
export const getCurrentProfile = cache(loadCurrentProfile);

/**
 * Employee pages under `/staff/*`: staff-role employees, plus HR-role position holders
 * (COO, Head of BD & Visa, Head of Admissions/HR) who use the same employee portal flow.
 * An HR Manager without a position keeps the HR workspace.
 */
export async function requireEmployee(): Promise<AuthenticatedProfile> {
  const profile = await requireAnyRole(["staff", "hr_manager"]);
  if (
    profile.role === "hr_manager" &&
    !(isPositionCode(profile.positionCode) && profile.positionCode !== "founder_ceo")
  ) {
    redirect(getDashboardPath("hr_manager"));
  }
  return profile;
}
