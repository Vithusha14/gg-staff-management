import "server-only";

import { requireAnyRole } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasDelegationContext } from "@/lib/supabase/impersonation";
import type { AuthenticatedProfile } from "@/lib/auth/types";

export class WhatsAppAccessError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.name = "WhatsAppAccessError";
    this.status = status;
  }
}

export async function requireWhatsAppUser() {
  return requireAnyRole(["admin", "hr_manager", "staff"]);
}

export function missingWhatsAppSchema(error: { code?: string; message?: string } | null) {
  const message = error?.message ?? "";
  return error?.code === "42P01" || error?.code === "PGRST205" || message.includes("comm_whatsapp_");
}

export async function requireWhatsAppAdminClient() {
  const admin = createAdminClient();
  if (!admin) throw new WhatsAppAccessError("WhatsApp inbox needs the server database key.", 503);
  return admin;
}

export async function assertWhatsAppWritable() {
  if (await hasDelegationContext()) {
    throw new WhatsAppAccessError("WhatsApp inbox actions are unavailable during impersonation.", 403);
  }
}

export function canAccessStaffAccount(profile: AuthenticatedProfile, staffId: string) {
  return profile.role === "admin" || profile.id === staffId;
}
