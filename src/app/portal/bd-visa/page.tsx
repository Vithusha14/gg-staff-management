import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { Handshake, Plane, FileClock, Wallet } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "BD & Visa Portal | Global Guidance" };
export const instant = false;

export default async function BdVisaDashboardPage() {
  const profile = await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const [partners, visas, logs, expenses] = await Promise.all([
    supabase.from("bd_partners").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("visa_cases").select("id", { count: "exact", head: true }),
    supabase.from("bd_daily_logs").select("id", { count: "exact", head: true }),
    supabase.from("bd_expenses").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const migrationHint =
    partners.error || visas.error
      ? "Apply migration 20261215160000_bd_visa_portal_tables.sql in Supabase to enable BD tables."
      : null;

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="BD & Visa Operations"
        title="Head of BD & Visa"
        description="Partners, visa processing from CAS to Visa, BD logs and expenses."
      />
      {migrationHint ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {migrationHint}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Active partners" value={partners.count ?? 0} icon={Handshake} tone="blue" supportingText="Agents & partners" />
        <MetricCard label="Visa cases" value={visas.count ?? 0} icon={Plane} tone="cyan" supportingText="All stages" />
        <MetricCard label="BD logs" value={logs.count ?? 0} icon={FileClock} tone="navy" supportingText="Daily entries" />
        <MetricCard label="Pending expenses" value={expenses.count ?? 0} icon={Wallet} tone="neutral" supportingText="Awaiting review" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["Partners", "/portal/bd-visa/partners"],
          ["Visa processing", "/portal/bd-visa/visa"],
          ["Daily logs", "/portal/bd-visa/logs"],
          ["Expenses", "/portal/bd-visa/expenses"],
          ["Partner comms", "/portal/bd-visa/partner-comms"],
          ["CP status", "/portal/bd-visa/cp-status"],
          ["Counselling", "/portal/bd-visa/counselling"],
          ["Reports", "/portal/bd-visa/reports"],
        ].map(([label, href]) => (
          <Link
            key={href}
            href={href}
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400"
          >
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
