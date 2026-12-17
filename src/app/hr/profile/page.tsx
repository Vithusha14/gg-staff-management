import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { ProfileSettingsForm, type ProfileInfo } from "./profile-settings";
import { profilePhotoUrl } from "@/lib/profile/photo";
import { parseSettings } from "./settings-config";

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

function accessLevel(row: Row): string | null {
  for (const k of ["access_level", "level", "clearance_level"]) {
    const v = row[k];
    if (typeof v === "number") return `L-${v}`;
    if (typeof v === "string" && v.trim() !== "") {
      const t = v.trim();
      return /^\d+$/.test(t) ? `L-${t}` : t;
    }
  }
  return null;
}

export default async function HrProfilePage() {
  const profile = await requireRole("hr_manager");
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

  const email = user?.email ?? str(row, ["email"]) ?? "";
  const metaName =
    typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";

  const fallbackName =
    str(row, ["full_name", "name", "display_name"]) ?? metaName ?? email.split("@")[0] ?? "";
  const fallbackMobile = str(row, ["phone", "mobile", "mobile_number", "phone_number"]) ?? "";

  const settings = parseSettings(user?.user_metadata, {
    displayName: fallbackName,
    mobile: fallbackMobile,
  });

  const status = str(row, ["employment_status", "status"]);

  const info: ProfileInfo = {
    email,
    username: str(row, ["username", "user_name"]) ?? (email ? email.split("@")[0] : ""),
    roleLabel: str(row, ["job_title", "designation", "position"]) ?? "HR Manager",
    employeeCode: str(row, ["employee_code", "employee_id", "staff_code", "employee_no"]),
    department: str(row, ["department", "team"]),
    accessLevel: accessLevel(row),
    status: status ? status.replace(/_/g, " ") : null,
    lastSignIn: user?.last_sign_in_at ?? null,
    photoUrl: profilePhotoUrl(str(row, ["avatar_path"])),
  };

  return <ProfileSettingsForm initial={settings} info={info} />;
}