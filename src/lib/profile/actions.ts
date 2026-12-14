"use server";

import { revalidatePath } from "next/cache";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { validateSettings, type ProfileSettings } from "./settings-config";

export type ActionResult = { ok: boolean; message: string };

const NAME_KEYS = ["full_name", "name", "display_name", "first_name"];
const PHONE_KEYS = ["phone", "mobile", "mobile_number", "phone_number"];

/**
 * Saves display name, mobile, avatar style, notification and general preferences.
 * Allowed for staff, HR, and admin (self-service).
 */
export async function saveProfileSettings(input: ProfileSettings): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager", "admin"]);

  const checked = validateSettings(input);
  if (!checked.ok) return { ok: false, message: checked.message };
  const settings = checked.value;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id !== profile.id) {
    return { ok: false, message: "Your session has expired. Please sign in again." };
  }

  const { error: authError } = await supabase.auth.updateUser({
    data: { full_name: settings.displayName, settings },
  });
  if (authError) {
    return { ok: false, message: `Could not save your settings: ${authError.message}` };
  }

  const { data: row } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (row) {
    const record = row as Record<string, unknown>;
    const patch: Record<string, string | null> = {};

    // Prefer splitting display name into first/last when those columns exist.
    if ("first_name" in record || "last_name" in record) {
      const parts = settings.displayName.trim().split(/\s+/);
      if ("first_name" in record) patch.first_name = parts[0] ?? settings.displayName;
      if ("last_name" in record) {
        patch.last_name = parts.length > 1 ? parts.slice(1).join(" ") : null;
      }
    } else {
      const nameKey = NAME_KEYS.find((k) => k in record);
      if (nameKey) patch[nameKey] = settings.displayName;
    }

    const phoneKey = PHONE_KEYS.find((k) => k in record);
    // Always write phone (including null) so a wrongly saved email/mobile can be cleared.
    if (phoneKey) patch[phoneKey] = settings.mobile.trim() || null;

    // Store chosen gradient avatar style in avatar_path as a style: token (no file upload).
    if ("avatar_path" in record) {
      patch.avatar_path = `style:${settings.avatarStyle}`;
    }

    if (Object.keys(patch).length > 0) {
      const { error: profileError } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", user.id);
      if (profileError) {
        return {
          ok: true,
          message: `Settings saved, but your profile record could not be updated (${profileError.message}).`,
        };
      }
    }
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Your changes have been saved." };
}

export async function changePassword(input: {
  current: string;
  next: string;
}): Promise<ActionResult> {
  const profile = await requireAnyRole(["staff", "hr_manager", "admin"]);

  const current = typeof input?.current === "string" ? input.current : "";
  const next = typeof input?.next === "string" ? input.next : "";

  if (!current) return { ok: false, message: "Enter your current password." };
  if (next.length < 8) {
    return { ok: false, message: "New password must be at least 8 characters." };
  }
  if (next === current) {
    return { ok: false, message: "New password must be different from the current one." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email || user.id !== profile.id) {
    return { ok: false, message: "Your session has expired. Please sign in again." };
  }

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: current,
  });
  if (verifyError) return { ok: false, message: "Current password is incorrect." };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { ok: false, message: `Could not update password: ${error.message}` };

  return { ok: true, message: "Password updated." };
}

export async function signOutOtherSessions(): Promise<ActionResult> {
  await requireAnyRole(["staff", "hr_manager", "admin"]);
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { ok: false, message: `Could not sign out other sessions: ${error.message}` };
  return { ok: true, message: "All other sessions have been signed out." };
}
