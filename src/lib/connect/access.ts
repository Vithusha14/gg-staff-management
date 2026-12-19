import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/server";
import { getDashboardPath, type AuthenticatedProfile } from "@/lib/auth/types";

export async function requireConnect(): Promise<AuthenticatedProfile> {
  const result = await getCurrentProfile();
  if (result.status === "unauthenticated") redirect("/login");
  if (result.status === "error") redirect("/login?reason=verification");
  if (result.status === "unavailable") redirect("/login?reason=account");
  if (result.profile.mustChangePassword) redirect("/auth/change-password");
  if (result.profile.role === "student") redirect(getDashboardPath("student"));
  return result.profile;
}
