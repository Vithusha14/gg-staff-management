import { SectionHeading } from "@/components/dashboard/section-heading";
import { PasswordChangeForm } from "@/components/settings/password-change-form";
import { PasswordChangeRequestPanel } from "@/components/profile/password-change-request-panel";
import { loadLatestPasswordRequest } from "@/lib/password-requests/server";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

const roleLabels: Record<AppRole, string> = {
  admin: "Admin",
  hr_manager: "HR Manager",
  staff: "Staff",
  student: "Student",
};

export async function AccountSettings({
  role,
  userId,
}: {
  role: AppRole;
  userId: string;
}) {
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("first_name, last_name, work_email, employment_status, department")
    .eq("id", userId)
    .maybeSingle();
  const canRequestPassword = role === "staff" || role === "hr_manager";
  const passwordRequest = canRequestPassword ? await loadLatestPasswordRequest(userId) : null;

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Account" title="Settings" description={role === "admin" ? "Manage your own authentication password and review profile details." : "Review profile details. Login passwords are managed by Admin."} />
      {error || !profile ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Account profile details could not be loaded.</p>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h3 className="font-bold text-slate-900">Account profile</h3>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Name", [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Not set"],
              ["Work email", profile.work_email || "Not set"],
              ["Role", roleLabels[role]],
              ["Employment status", profile.employment_status.replaceAll("_", " ")],
              ["Department", profile.department || "Not set"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                <dd className="mt-1 break-words text-sm font-medium text-slate-800">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-500">Roles, authentication email, and organization-wide preferences are not editable here.</p>
        </section>
      )}
      {role === "admin" ? <PasswordChangeForm /> : null}
      {canRequestPassword && passwordRequest ? (
        <PasswordChangeRequestPanel
          latestStatus={passwordRequest.status}
          requestedAt={passwordRequest.requestedAt}
        />
      ) : null}
      <p className="text-xs text-slate-500">Theme and notification preference persistence is not available in the current database schema.</p>
    </div>
  );
}
