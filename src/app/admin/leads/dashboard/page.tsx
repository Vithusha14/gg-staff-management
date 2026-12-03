import type { Metadata } from "next";
import Link from "next/link";
import {
  CircleAlert,
  ClipboardList,
  GitBranch,
  UsersRound,
} from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leads Dashboard | Global Guidance" };

export default async function AdminLeadsDashboardPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [total, unassigned, newLeads, qualified] = await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .is("assigned_to", null),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "new"),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "qualified"),
  ]);
  const failed = [total.error, unassigned.error, newLeads.error, qualified.error].some(
    Boolean,
  );

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Student pipeline"
        title="Leads dashboard"
        description="Live lead volume and assignment indicators from the database."
      />
      {failed ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Lead metrics could not be loaded. Confirm the database connection and access policies.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Total leads" value={total.count ?? 0} supportingText="Lead records" icon={ClipboardList} tone="blue" />
          <MetricCard label="Unassigned" value={unassigned.count ?? 0} supportingText="Awaiting a staff assignment" icon={UsersRound} tone="neutral" />
          <MetricCard label="New" value={newLeads.count ?? 0} supportingText="Not yet marked contacted" icon={CircleAlert} tone="cyan" />
          <MetricCard label="Qualified" value={qualified.count ?? 0} supportingText="Marked qualified by the team" icon={GitBranch} tone="navy" />
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Link href="/admin/leads" className="rounded-xl bg-sky-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-900">Open lead centre</Link>
        <Link href="/admin/leads/distribution" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Review distribution</Link>
        <Link href="/admin/leads/pipeline" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">View pipeline</Link>
      </div>
    </div>
  );
}
