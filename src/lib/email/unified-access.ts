import "server-only";

import type { AuthenticatedProfile } from "@/lib/auth/types";
import { createAdminClient } from "@/lib/supabase/admin";

/** Unified multi-account inbox is limited to Admin and the BD Executive -1 login. */
export const UNIFIED_MAIL_USERNAME = "bd-executive-1";

export async function canUseUnifiedMailbox(profile: AuthenticatedProfile) {
  if (profile.role === "admin") return true;
  if (profile.role !== "staff" && profile.role !== "hr_manager") return false;
  const admin = createAdminClient();
  if (!admin) return false;
  const { data } = await admin.from("profiles").select("username, position_code").eq("id", profile.id).maybeSingle();
  const username = typeof data?.username === "string" ? data.username.trim().toLowerCase() : "";
  return username === UNIFIED_MAIL_USERNAME && data?.position_code === "bd_executive";
}
