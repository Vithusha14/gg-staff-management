import type { Metadata } from "next";
import { UsersRound } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Staff Dashboard | Global Guidance",
};

export default async function AdminStaffDashboardPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [staff, hr, inactive] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "staff"),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "hr_manager"),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .in("employment_status", ["inactive", "terminated"])
      .neq("role", "admin"),
  ]);
  const failed = [staff.error, hr.error, inactive.error].some(Boolean);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="People operations"
        title="Staff dashboard"
        description="A current overview of the team profiles visible to your Admin role."
      />
      {failed ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Staff metrics could not be loaded. Refresh the page or contact an
          administrator if this continues.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <MetricCard
            label="Staff members"
            value={staff.count ?? 0}
            supportingText="Profiles with the staff role"
            icon={UsersRound}
            tone="blue"
          />
          <MetricCard
            label="HR managers"
            value={hr.count ?? 0}
            supportingText="Profiles with the HR Manager role"
            icon={UsersRound}
            tone="cyan"
          />
          <MetricCard
            label="Inactive or terminated"
            value={inactive.count ?? 0}
            supportingText="Non-admin profiles requiring review"
            icon={UsersRound}
            tone="neutral"
          />
        </div>
      )}
    </div>
  );
}
