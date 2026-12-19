import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { Users, Video } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Jr Counsellor & TikTok | Global Guidance" };
export const instant = false;

export default async function JrCounsellorDashboard() {
  const profile = await requirePosition(["jr_counsellor_tiktok"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const [assigned, content] = await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("assigned_to", profile.id),
    supabase.from("marketing_content").select("id", { count: "exact", head: true }),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Jr Counsellor & TikTok"
        title="Counselling + Content"
        description="Junior counselling tools plus TikTok / short-form content tracking."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <MetricCard label="Assigned leads" value={assigned.count ?? 0} supportingText="Your students" icon={Users} tone="blue" />
        <MetricCard label="Content items" value={content.error ? 0 : (content.count ?? 0)} supportingText="Marketing tracker" icon={Video} tone="cyan" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["Leads", paths.leads],
          ["Follow-ups", paths.followups],
          ["Course Finder", paths.courseFinder],
          ["Content tracker", "/portal/jr-counsellor/content"],
          ["Content calendar", "/portal/marketing/calendar"],
          ["Performance", "/portal/jr-counsellor/performance"],
          ["WhatsApp", "/portal/counsellor/whatsapp"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
