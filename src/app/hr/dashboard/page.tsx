import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, UsersRound } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "HR Dashboard | Global Guidance",
};

export default async function HrDashboardPage() {
  await requireRole("hr_manager");
  const supabase = await createClient();
  const [staff, leads, followups] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "staff"),
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase.from("lead_followups").select("id", { count: "exact", head: true }),
  ]);
  const errors = [staff.error, leads.error, followups.error];

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="People operations"
        title="HR Manager Dashboard"
        description="Monitor staff profiles, lead assignments, and recorded follow-up activity."
      />
      {errors.some(Boolean) ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Some HR dashboard data is unavailable. Lead and follow-up access
          requires the approved workflow migration and matching hosted policies.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          label="Staff members"
          value={staff.count ?? "—"}
          supportingText="Profiles with the staff role"
          icon={UsersRound}
          tone="blue"
        />
        <MetricCard
          label="Leads"
          value={leads.error ? "—" : leads.count ?? 0}
          supportingText="Visible to your HR role"
          icon={ClipboardList}
          tone="cyan"
        />
        <MetricCard
          label="Follow-up records"
          value={followups.error ? "—" : followups.count ?? 0}
          supportingText="Logged lead interactions"
          icon={ClipboardList}
          tone="navy"
        />
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-slate-900">HR workspace</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/hr/staff"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Manage staff
          </Link>
          <Link
            href="/hr/leads"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Monitor leads
          </Link>
          <Link
            href="/hr/follow-ups"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Follow-up history
          </Link>
        </div>
      </section>
    </div>
  );
}
