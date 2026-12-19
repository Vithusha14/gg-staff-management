import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenCheck, CircleAlert, ClipboardList, FileText } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { colomboDate } from "@/lib/attendance/today";
import { BLOCKED_STATUSES, OFFER_STATUSES } from "@/lib/admissions/application-status";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admissions Executive | Global Guidance" };
export const instant = false;

export default async function AdmissionsExecutiveDashboard() {
  const profile = await requirePosition(["admissions_executive"]);
  const supabase = await createClient();
  const today = colomboDate();
  const dayStart = `${today}T00:00:00+05:30`;
  const dayEnd = `${today}T23:59:59+05:30`;

  const [total, pending, offers, submittedToday] = await Promise.all([
    supabase.from("student_applications").select("id", { count: "exact", head: true }),
    supabase
      .from("student_applications")
      .select("id", { count: "exact", head: true })
      .in("application_status", BLOCKED_STATUSES),
    supabase
      .from("student_applications")
      .select("id", { count: "exact", head: true })
      .in("application_status", OFFER_STATUSES),
    supabase
      .from("student_applications")
      .select("id", { count: "exact", head: true })
      .gte("created_at", dayStart)
      .lte("created_at", dayEnd),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Application Processing Workspace"
        description="Track submissions, offers, blocked files and payments. Shared attendance/EOD/tasks stay in My Work."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="All applications" value={total.count ?? 0} supportingText="Student applications" icon={ClipboardList} tone="blue" />
        <MetricCard label="Created today" value={submittedToday.count ?? 0} supportingText={today} icon={BookOpenCheck} tone="cyan" />
        <MetricCard label="Pending / blocked" value={pending.count ?? 0} supportingText="Docs, entry or closed programme" icon={CircleAlert} tone="navy" />
        <MetricCard label="Offer stage & beyond" value={offers.count ?? 0} supportingText="Offers, CAS, visa, enrolled" icon={FileText} tone="neutral" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["Submitted today", "/portal/admissions-executive/submitted"],
          ["Offers & updates", "/portal/admissions-executive/offers"],
          ["Pending / blocked", "/portal/admissions-executive/blocked"],
          ["All applications", "/portal/admissions-executive/applications"],
          ["Payment tracker", "/portal/admissions-executive/payments"],
          ["SOP builder", "/portal/admissions-executive/sop"],
          ["Interview prep", "/portal/admissions-executive/interview-prep"],
          ["Daily report", "/portal/admissions-executive/reports"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
