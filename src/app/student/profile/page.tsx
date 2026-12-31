import type { Metadata } from "next";
import {
  ProfileSettingsForm,
  type ProfileInfo,
} from "@/components/profile/editable-profile-settings";

import { requireRole } from "@/lib/auth/server";
import { profilePhotoUrl } from "@/lib/profile/photo";
import { parseSettings } from "@/lib/profile/settings-config";
import { getLinkedStudentLead, pipelineLabel } from "@/lib/student/server";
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

export default async function StudentProfilePage() {
  const profile = await requireRole("student");
  const supabase = await createClient();
  const lead = await getLinkedStudentLead(profile.id);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", profile.id)
    .maybeSingle();
  const row = (data ?? {}) as Row;

  const email = user?.email ?? str(row, ["work_email", "email"]) ?? "";
  const fromParts = [str(row, ["first_name"]), str(row, ["last_name"])]
    .filter(Boolean)
    .join(" ")
    .trim();

  const fallbackName =
    fromParts || lead?.student_name || email.split("@")[0] || "Student";
  const fallbackMobile =
    str(row, ["phone", "mobile", "mobile_number", "phone_number"]) ??
    lead?.student_phone ??
    "";

  const settings = parseSettings(user?.user_metadata, {
    displayName: fallbackName,
    mobile: fallbackMobile,
  });

  const avatarPath = str(row, ["avatar_path"]);
  if (avatarPath?.startsWith("style:")) {
    settings.avatarStyle = avatarPath.slice("style:".length);
  }

  const info: ProfileInfo = {
    email,
    username: email ? email.split("@")[0] : "",
    roleLabel: "Student",
    employeeCode: null,
    department: lead ? pipelineLabel(lead.pipeline_stage) : null,
    accessLevel: null,
    status: "active",
    lastSignIn: user?.last_sign_in_at ?? null,
    photoUrl: profilePhotoUrl(avatarPath),
  };

  const cardName = settings.displayName || lead?.student_name || fallbackName;
  const cardPhone = settings.mobile || lead?.student_phone || "";

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">My Profile</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Update your display details. Application status stays managed by Global Guidance staff.
        </p>
      </header>
      {lead ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm shadow-sm">
          <p className="font-semibold text-[var(--text-primary)]">{cardName}</p>
          <p className="mt-1 text-[var(--text-secondary)]">
            {lead.student_email || email}
            {cardPhone ? ` · ${cardPhone}` : ""}
          </p>
          <p className="mt-1 text-[var(--text-muted)]">
            Interest: {lead.course_interest || "-"} · Stage: {pipelineLabel(lead.pipeline_stage)}
          </p>
        </section>
      ) : null}
      <ProfileSettingsForm initial={settings} info={info} allowPasswordChange={false} />
    </div>
  );
}
