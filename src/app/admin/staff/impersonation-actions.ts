"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";
import { getHomePath } from "@/lib/positions/paths";
import { createActorClient } from "@/lib/supabase/server";
import { DELEGATION_MAX_AGE_SECONDS, IMPERSONATION_COOKIE, isDelegationSigningConfigured } from "@/lib/supabase/impersonation";

export async function startImpersonation(formData: FormData) {
  await requireRole("admin");
  if (!isDelegationSigningConfigured()) redirect("/admin/staff/activity?tab=screenshots&impersonation=not-configured");
  const subjectId = String(formData.get("subjectId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(subjectId)) redirect("/admin/staff/activity?tab=screenshots&impersonation=invalid");

  const supabase = await createActorClient();
  const { data, error } = await supabase.rpc("start_admin_impersonation", { _subject_id: subjectId });
  if (error || !data?.length) {
    console.error("Could not start delegated session.", error?.code ?? "unknown", error?.message ?? "");
    redirect("/admin/staff/activity?tab=screenshots&impersonation=failed");
  }
  const session = data[0] as { session_id: string; subject_id: string };
  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, employment_status, first_name, last_name, job_title, position_code")
    .eq("id", session.subject_id)
    .single();
  if (profileError || !profileData || profileData.role === "admin" || profileData.employment_status !== "active") {
    await supabase.rpc("end_admin_impersonation", { _id: session.session_id });
    redirect("/admin/staff/activity?tab=screenshots&impersonation=failed");
  }

  const cookieStore = await cookies();
  cookieStore.set(IMPERSONATION_COOKIE, session.session_id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: DELEGATION_MAX_AGE_SECONDS,
  });
  return { path: getHomePath({
    id: profileData.id,
    email: null,
    fullName: [profileData.first_name, profileData.last_name].filter(Boolean).join(" ") || "Employee",
    jobTitle: profileData.job_title,
    positionCode: profileData.position_code,
    role: profileData.role,
    employmentStatus: profileData.employment_status,
    mustChangePassword: false,
  }) };
}

export async function endImpersonation() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(IMPERSONATION_COOKIE)?.value;
  if (sessionId && /^[0-9a-f-]{36}$/i.test(sessionId)) {
    const supabase = await createActorClient();
    const { data, error } = await supabase.rpc("end_admin_impersonation", { _id: sessionId });
    if (error || data !== true) {
      console.error("Could not revoke delegated session.", error?.code ?? "unknown");
      redirect("/staff/dashboard?impersonation=exit-failed");
    }
  }
  cookieStore.delete(IMPERSONATION_COOKIE);
  return { path: "/admin/dashboard" };
}
