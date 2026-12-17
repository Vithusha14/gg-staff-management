import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { FileClock, Handshake, Wallet } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "BD Executive | Global Guidance" };

export default async function BdExecutiveDashboard() {
  const profile = await requirePosition(["bd_executive"]);
  const supabase = await createClient();
  const [partners, logs, expenses] = await Promise.all([
    supabase.from("bd_partners").select("id", { count: "exact", head: true }),
    supabase.from("bd_daily_logs").select("id", { count: "exact", head: true }).eq("author_id", profile.id),
    supabase.from("bd_expenses").select("id", { count: "exact", head: true }).eq("author_id", profile.id),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="BD Executive"
        title="Field BD Workspace"
        description="Partner leads, field visits, daily logs and expense claims."
      />
      {(partners.error || logs.error) ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Apply migration 20261215160000_bd_visa_portal_tables.sql for BD tables.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Partners" value={partners.count ?? 0} supportingText="Network" icon={Handshake} tone="blue" />
        <MetricCard label="My BD logs" value={logs.count ?? 0} supportingText="Daily entries" icon={FileClock} tone="cyan" />
        <MetricCard label="My expenses" value={expenses.count ?? 0} supportingText="Claims" icon={Wallet} tone="navy" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["Capture lead", "/staff/leads/new"],
          ["Partners", "/portal/bd-executive/partners"],
          ["Partner comms", "/portal/bd-executive/partner-comms"],
          ["Field visits", "/portal/bd-executive/field-visits"],
          ["Daily log", "/portal/bd-executive/logs"],
          ["Expenses", "/portal/bd-executive/expenses"],
          ["Reports", "/portal/bd-executive/reports"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
