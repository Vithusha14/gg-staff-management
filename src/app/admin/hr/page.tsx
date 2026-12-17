import type { Metadata } from "next";
import Link from "next/link";
import { UsersRound } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Overview | Global Guidance" };

export default async function AdminHrOverviewPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [hr, staff, active] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "hr_manager"),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "staff"),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("employment_status", "active").neq("role", "admin"),
  ]);
  const failed = [hr.error, staff.error, active.error].some(Boolean);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="People operations" title="HR overview" description="Current HR and staff profile counts from the database." />
      {failed ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">HR metrics could not be loaded.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard label="HR managers" value={hr.count ?? 0} supportingText="Profiles with HR Manager role" icon={UsersRound} />
          <MetricCard label="Staff members" value={staff.count ?? 0} supportingText="Profiles with staff role" icon={UsersRound} tone="cyan" />
          <MetricCard label="Active employees" value={active.count ?? 0} supportingText="Non-admin profiles with active status" icon={UsersRound} tone="navy" />
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Link href="/admin/hr/new" className="rounded-xl bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900">Invite HR Manager</Link>
        <Link href="/admin/hr/staff" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Staff monitoring</Link>
        <Link href="/admin/hr/leads" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Lead monitoring</Link>
        <Link href="/admin/hr/activity" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Activity log</Link>
      </div>
    </div>
  );
}
