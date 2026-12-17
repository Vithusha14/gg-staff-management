import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

const AUTH_EMAIL_DOMAIN = "auth.gg.internal";

/** Normalize login username (case-insensitive, trimmed). */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsername(raw: string): boolean {
  const u = normalizeUsername(raw);
  return /^[a-z][a-z0-9._-]{2,31}$/.test(u);
}

/** Synthetic Auth email — never show to clients. */
export function buildStaffAuthEmail(username: string): string {
  return `staff.${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;
}

export function looksLikeEmail(value: string): boolean {
  return value.trim().includes("@");
}

/**
 * Resolve a login identifier to the Supabase Auth email.
 * Username → internal identity (service role). Real emails pass through (students / legacy).
 */
export async function resolveAuthEmailForLogin(
  identifier: string,
): Promise<{ ok: true; email: string } | { ok: false; message: string }> {
  const raw = identifier.trim();
  if (!raw) {
    return { ok: false, message: "Enter your username or email." };
  }

  if (looksLikeEmail(raw)) {
    return { ok: true, email: raw.toLowerCase() };
  }

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false,
      message:
        "Username sign-in is not configured. Contact an administrator.",
    };
  }

  const username = normalizeUsername(raw);
  const { data, error } = await admin.rpc("resolve_staff_auth_email", {
    p_username: username,
  });

  if (error) {
    // Fallback direct lookup if RPC not migrated yet
    const { data: profile } = await admin
      .from("profiles")
      .select("id")
      .ilike("username", username)
      .limit(1)
      .maybeSingle();

    if (!profile?.id) {
      return { ok: false, message: "Username or password is incorrect." };
    }

    const { data: identity } = await admin
      .from("staff_auth_identities")
      .select("auth_email")
      .eq("user_id", profile.id)
      .maybeSingle();

    if (!identity?.auth_email) {
      return {
        ok: false,
        message:
          "This username is not linked to a login identity. Contact an administrator.",
      };
    }

    return { ok: true, email: String(identity.auth_email) };
  }

  if (!data || typeof data !== "string") {
    return { ok: false, message: "Username or password is incorrect." };
  }

  return { ok: true, email: data };
}

export async function logStaffAccountEvent(input: {
  actorId: string | null;
  subjectUserId: string;
  eventType:
    | "account_created"
    | "password_reset"
    | "position_changed"
    | "account_deactivated"
    | "account_activated"
    | "work_email_updated"
    | "username_assigned"
    | "first_password_changed"
    | "password_changed";
  metadata?: Record<string, unknown>;
}) {
  const admin = createAdminClient();
  if (!admin) return;

  const { error } = await admin.from("staff_account_events").insert({
    actor_id: input.actorId,
    subject_user_id: input.subjectUserId,
    event_type: input.eventType,
    metadata: input.metadata ?? {},
  });

  if (error) {
    console.error("staff_account_events insert failed.", error.code ?? "unknown");
  }
}
