import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { ChartNoAxesCombined, Video } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Marketing Portal | Global Guidance" };
export const instant = false;

export default async function MarketingDashboard() {
  const profile = await requirePosition(["marketing_social_lead", "jr_counsellor_tiktok"]);
  const supabase = await createClient();
  const [content, campaigns] = await Promise.all([
    supabase.from("marketing_content").select("id, status"),
    supabase.from("marketing_campaigns").select("id, spend, leads_count"),
  ]);

  const published = (content.data ?? []).filter((r) => r.status === "published").length;
  const spend = (campaigns.data ?? []).reduce((s, r) => s + Number(r.spend ?? 0), 0);
  const leads = (campaigns.data ?? []).reduce((s, r) => s + Number(r.leads_count ?? 0), 0);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Marketing & Content"
        title="Marketing Dashboard"
        description="Content production, campaigns, lead sources and performance."
      />
      {content.error ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Apply migration 20261215170000_phase3_ops_portal_tables.sql for marketing tables.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Content items" value={(content.data ?? []).length} supportingText="All statuses" icon={Video} tone="blue" />
        <MetricCard label="Published" value={published} supportingText="Live pieces" icon={Video} tone="cyan" />
        <MetricCard label="Campaign spend" value={spend.toLocaleString("en-LK")} supportingText="LKR" icon={ChartNoAxesCombined} tone="navy" />
        <MetricCard label="Campaign leads" value={leads} supportingText="Tracked results" icon={ChartNoAxesCombined} tone="neutral" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["Content production", "/portal/marketing/content"],
          ["Calendar", "/portal/marketing/calendar"],
          ["Campaigns", "/portal/marketing/campaigns"],
          ["Lead sources", "/portal/marketing/lead-sources"],
          ["Analytics", "/portal/marketing/analytics"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
