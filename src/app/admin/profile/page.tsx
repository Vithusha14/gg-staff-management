import type { Metadata } from "next";
import { ProfileSettingsForm, type ProfileInfo } from "@/components/profile/editable-profile-settings";
import { requireRole } from "@/lib/auth/server";
import { getPositionLabel } from "@/lib/positions/catalog";
import { profilePhotoUrl } from "@/lib/profile/photo";
import { parseSettings } from "@/lib/profile/settings-config";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "My Profile | Global Guidance",
};

type Row = Record<string, unknown>;

function str(row: Row, keys: string[]): string | null {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}

/** Admin (Founder & CEO) personal profile – same editable form as Staff and HR. */
export default async function AdminProfilePage() {
  const profile = await requireRole("admin");
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", profile.id)
    .maybeSingle();
  const row = (data ?? {}) as Row;

  const email = user?.email ?? str(row, ["work_email", "email"]) ?? profile.email ?? "";
  const metaName =
    typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";

  const fromParts = [str(row, ["first_name"]), str(row, ["last_name"])]
    .filter(Boolean)
    .join(" ")
    .trim();

  const fallbackName =
    fromParts ||
    str(row, ["full_name", "name", "display_name"]) ||
    metaName ||
    profile.fullName ||
    email.split("@")[0] ||
    "";
  const fallbackMobile = str(row, ["phone", "mobile", "mobile_number", "phone_number"]) ?? "";

  const settings = parseSettings(user?.user_metadata, {
    displayName: fallbackName,
    mobile: fallbackMobile,
  });

  const avatarPath = str(row, ["avatar_path"]);
  if (avatarPath?.startsWith("style:")) {
    settings.avatarStyle = avatarPath.slice("style:".length);
  }

  const status = str(row, ["employment_status", "status"]);
  const positionLabel = getPositionLabel(str(row, ["position_code"]) ?? "founder_ceo");

  const info: ProfileInfo = {
    email,
    username: str(row, ["username", "user_name"]) ?? (email ? email.split("@")[0] : ""),
    roleLabel: str(row, ["job_title", "designation"]) ?? positionLabel ?? "Founder & CEO",
    employeeCode: str(row, ["employee_code", "employee_id", "staff_code", "employee_no"]),
    department: str(row, ["department", "team"]) ?? "Executive",
    accessLevel: "Super Admin",
    status: status ? status.replace(/_/g, " ") : null,
    lastSignIn: user?.last_sign_in_at ?? null,
    photoUrl: profilePhotoUrl(avatarPath),
  };

  return <ProfileSettingsForm initial={settings} info={info} allowPasswordChange={false} />;
}
