"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/server";
import type { AppRole } from "@/lib/auth/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { hasDelegationContext, readDelegationStatusForRequest } from "@/lib/supabase/impersonation";
import { AVATAR_STYLES, validateSettings, type ProfileSettings } from "./settings-config";

export type ActionResult = { ok: boolean; message: string; photoUrl?: string };

const NAME_KEYS = ["full_name", "name", "display_name", "first_name"];
const PHONE_KEYS = ["phone", "mobile", "mobile_number", "phone_number"];

const PROFILE_ROLES: readonly AppRole[] = [
  "staff",
  "hr_manager",
  "admin",
  "student",
];

async function requireProfileActor(): Promise<
  | { ok: true; id: string; role: AppRole }
  | { ok: false; message: string }
> {
  const result = await getCurrentProfile();
  if (result.status === "unauthenticated") {
    return { ok: false, message: "Your session has expired. Please sign in again." };
  }
  if (result.status === "error" || result.status === "unavailable") {
    return { ok: false, message: "Could not verify your account. Please sign in again." };
  }
  if (!PROFILE_ROLES.includes(result.profile.role)) {
    return { ok: false, message: "You cannot update this profile." };
  }
  return { ok: true, id: result.profile.id, role: result.profile.role };
}

/**
 * Saves display name, mobile, avatar style, notification and general preferences.
 * Self-service for staff, HR, admin, and student.
 * Does not redirect on auth failure - returns an error the form can show.
 */
export async function saveProfileSettings(input: ProfileSettings): Promise<ActionResult> {
  const actor = await requireProfileActor();
  if (!actor.ok) return actor;

  const checked = validateSettings(input);
  if (!checked.ok) return { ok: false, message: checked.message };
  const settings = checked.value;
  const delegation = await readDelegationStatusForRequest();
  if (!delegation.active && await hasDelegationContext()) {
    return { ok: false, message: "The impersonation session has expired. Exit impersonation before continuing." };
  }

  const supabase = await createClient();
  const { data: { user } } = delegation.active
    ? { data: { user: null } }
    : await supabase.auth.getUser();
  if (!delegation.active && (!user || user.id !== actor.id)) {
    return { ok: false, message: "Your session has expired. Please sign in again." };
  }

  // Never send an Auth mutation through the preserved Admin session. Delegated
  // profile edits update only the employee row under the employee JWT/RLS.
  if (!delegation.active) {
    const { error: authError } = await supabase.auth.updateUser({
      data: { full_name: settings.displayName, settings },
    });
    if (authError) {
      return { ok: false, message: `Could not save your settings: ${authError.message}` };
    }
  }

  const subjectId = actor.id;
  const { data: row } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", subjectId)
    .maybeSingle();

  let profileWriteError: string | null = null;

  if (row) {
    const record = row as Record<string, unknown>;
    const patch: Record<string, string | null> = {};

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
    if (phoneKey) patch[phoneKey] = settings.mobile.trim() || null;

    if ("avatar_path" in record) {
      const current = typeof record.avatar_path === "string" ? record.avatar_path : "";
      // A real uploaded photo stays. Gradient styles can still be changed.
      if (!current || current.startsWith("style:")) {
        patch.avatar_path = `style:${settings.avatarStyle}`;
      }
    }

    if (Object.keys(patch).length > 0) {
      const { error: profileError } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", subjectId);
      if (profileError) {
        profileWriteError = profileError.message;
        console.error("Profile row update failed.", profileError.message);
      }
    }
  }

  // Student portal card / staff CRM still read leads.student_*; keep them in sync.
  if (actor.role === "student") {
    const admin = createAdminClient();
    const leadClient = admin ?? supabase;
    const leadPatch = {
      student_name: settings.displayName,
      student_phone: settings.mobile.trim() || null,
    };
    const { error: leadError } = await leadClient
      .from("leads")
      .update(leadPatch)
      .eq("student_user_id", subjectId);
    if (leadError) {
      console.error("Linked lead profile sync failed.", leadError.message);
      // Auth/profile already saved - don't fail the whole save for lead sync.
    }
  }

  revalidatePath("/", "layout");
  revalidatePath("/student/profile");
  revalidatePath("/student/dashboard");
  revalidatePath("/staff/profile");
  revalidatePath("/hr/profile");
  revalidatePath("/admin/profile");

  if (profileWriteError) {
    return {
      ok: true,
      message: `Settings saved, but your profile record could not be fully updated (${profileWriteError}).`,
    };
  }

  return { ok: true, message: "Your changes have been saved." };
}

export async function changePassword(_input: {
  current: string;
  next: string;
}): Promise<ActionResult> {
  const actor = await requireProfileActor();
  if (!actor.ok) return actor;
  return {
    ok: false,
    message: "Username and password cannot be changed from My Profile. Ask Admin if you need a password reset.",
  };
}

const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Uploads a profile photo for the signed-in person, or for a staff member when the actor is Admin or HR. */
export async function uploadProfilePhoto(formData: FormData): Promise<ActionResult> {
  const actor = await requireProfileActor();
  if (!actor.ok) return actor;

  const requested = String(formData.get("userId") ?? "").trim();
  const target = requested || actor.id;
  if (target !== actor.id && actor.role !== "admin" && actor.role !== "hr_manager") {
    return { ok: false, message: "You can only change your own profile photo." };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose a photo to upload." };
  }
  if (file.size > 2 * 1024 * 1024) {
    return { ok: false, message: "Photo must be 2 MB or smaller." };
  }
  const extension = PHOTO_TYPES[file.type];
  if (!extension) return { ok: false, message: "Use a JPG, PNG or WebP image." };

  const delegated = await hasDelegationContext();
  if (delegated && !(await readDelegationStatusForRequest()).active) {
    return { ok: false, message: "The impersonation session has expired. Exit impersonation before continuing." };
  }
  const admin = delegated ? null : createAdminClient();
  const supabase = admin ?? (await createClient());
  const path = `${target}/avatar.${extension}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error: uploadError } = await supabase.storage.from("profile-photos").upload(path, bytes, {
    contentType: file.type,
    upsert: true,
    cacheControl: "60",
  });
  if (uploadError) {
    console.error("Profile photo upload failed.", uploadError.message);
    return {
      ok: false,
      message: "Photo could not be saved. Apply the profile photos database update, then try again.",
    };
  }

  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", target);
  if (error) {
    console.error("Profile photo path update failed.", error.message);
    return { ok: false, message: "The photo uploaded, but the profile could not be linked to it." };
  }

  revalidatePath("/admin/staff");
  revalidatePath(`/admin/staff/${target}`);
  revalidatePath("/hr/staff");
  revalidatePath(`/hr/staff/${target}`);
  revalidatePath("/staff/profile");
  revalidatePath("/hr/profile");
  revalidatePath("/admin/profile");
  revalidatePath("/student/profile");

  const { profilePhotoUrl } = await import("./photo");
  const photoUrl = profilePhotoUrl(path);
  return {
    ok: true,
    message: "Profile photo updated.",
    photoUrl: photoUrl ? `${photoUrl}?v=${Date.now()}` : undefined,
  };
}

const PHOTO_OBJECT_NAMES = ["avatar.jpg", "avatar.png", "avatar.webp"] as const;

/** Removes the uploaded profile photo and restores the gradient avatar. */
export async function removeProfilePhoto(formData: FormData): Promise<ActionResult> {
  const actor = await requireProfileActor();
  if (!actor.ok) return actor;

  const requested = String(formData.get("userId") ?? "").trim();
  const target = requested || actor.id;
  if (target !== actor.id && actor.role !== "admin" && actor.role !== "hr_manager") {
    return { ok: false, message: "You can only change your own profile photo." };
  }

  const delegated = await hasDelegationContext();
  if (delegated && !(await readDelegationStatusForRequest()).active) {
    return { ok: false, message: "The impersonation session has expired. Exit impersonation before continuing." };
  }
  const admin = delegated ? null : createAdminClient();
  const supabase = admin ?? (await createClient());

  const { data: row } = await supabase
    .from("profiles")
    .select("avatar_path")
    .eq("id", target)
    .maybeSingle();
  const currentPath = typeof row?.avatar_path === "string" ? row.avatar_path : "";
  if (!currentPath || currentPath.startsWith("style:")) {
    return { ok: false, message: "There is no uploaded profile photo to remove." };
  }

  const toRemove = PHOTO_OBJECT_NAMES.map((name) => `${target}/${name}`);
  if (!toRemove.includes(currentPath) && !currentPath.startsWith("style:")) {
    toRemove.push(currentPath);
  }
  const { error: removeError } = await supabase.storage.from("profile-photos").remove(toRemove);
  if (removeError) {
    console.error("Profile photo remove failed.", removeError.message);
    return { ok: false, message: "The profile photo could not be removed. Try again." };
  }

  const requestedStyle = String(formData.get("avatarStyle") ?? "").trim();
  const styleId = AVATAR_STYLES.some((style) => style.id === requestedStyle)
    ? requestedStyle
    : "indigo";

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_path: `style:${styleId}` })
    .eq("id", target);
  if (error) {
    console.error("Profile photo path clear failed.", error.message);
    return { ok: false, message: "The file was removed, but the profile could not be updated." };
  }

  revalidatePath("/admin/staff");
  revalidatePath(`/admin/staff/${target}`);
  revalidatePath("/hr/staff");
  revalidatePath(`/hr/staff/${target}`);
  revalidatePath("/staff/profile");
  revalidatePath("/hr/profile");
  revalidatePath("/admin/profile");
  revalidatePath("/student/profile");
  revalidatePath("/", "layout");

  return { ok: true, message: "Profile photo removed." };
}

export async function signOutOtherSessions(): Promise<ActionResult> {
  const actor = await requireProfileActor();
  if (!actor.ok) return actor;
  if (await hasDelegationContext()) {
    return { ok: false, message: "Session management is unavailable during impersonation." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { ok: false, message: `Could not sign out other sessions: ${error.message}` };
  return { ok: true, message: "All other sessions have been signed out." };
}
