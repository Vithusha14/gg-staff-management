import { SectionHeading } from "@/components/dashboard/section-heading";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

const roleLabels: Record<AppRole, string> = {
  admin: "Admin",
  hr_manager: "HR Manager",
  staff: "Staff",
  student: "Student",
};

function ProfileField({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-slate-800">{value || "Not set"}</dd>
    </div>
  );
}

export async function ProfileSummary({
  userId,
  role,
}: {
  userId: string;
  role: Extract<AppRole, "hr_manager" | "staff">;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("first_name, last_name, work_email, phone, department, job_title, employment_status, hired_on")
    .eq("id", userId)
    .maybeSingle();

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Your account"
        title="My Profile"
        description="Profile details are read-only here. Authentication email and role changes are not managed from this page."
      />
      {error || !data ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Your profile details could not be loaded.
        </p>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h3 className="text-lg font-bold text-slate-900">
            {[data.first_name, data.last_name]
              .filter((name): name is string => Boolean(name?.trim()))
              .join(" ") || "Team member"}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            {roleLabels[role]} · {data.employment_status.replace(/_/g, " ")}
          </p>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ProfileField label="Work email" value={data.work_email} />
            <ProfileField label="Phone" value={data.phone} />
            <ProfileField label="Department" value={data.department} />
            <ProfileField label="Job title" value={data.job_title} />
            <ProfileField label="Employment status" value={data.employment_status.replace(/_/g, " ")} />
            <ProfileField label="Hired on" value={data.hired_on} />
          </dl>
        </section>
      )}
    </div>
  );
}
