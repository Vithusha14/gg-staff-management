import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, ClipboardList, Users } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Student Counsellor | Global Guidance" };

export default async function CounsellorDashboard() {
  const profile = await requirePosition(["student_counsellor"]);
  const paths = commonModulePaths(profile.role);
  const supabase = await createClient();

  const [assigned, followups, apps] = await Promise.all([
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("assigned_to", profile.id),
    supabase
      .from("lead_followups")
      .select("id", { count: "exact", head: true })
      .eq("author_id", profile.id),
    supabase.from("student_applications").select("id", { count: "exact", head: true }),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Student Counsellor"
        title="Counsellor Dashboard"
        description="Assigned leads, follow-ups, shortlisting and student support tools."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Assigned leads" value={assigned.count ?? 0} supportingText="Your pipeline" icon={Users} tone="blue" />
        <MetricCard label="Follow-ups logged" value={followups.count ?? 0} supportingText="By you" icon={CalendarClock} tone="cyan" />
        <MetricCard label="Applications visible" value={apps.error ? 0 : (apps.count ?? 0)} supportingText="According to access" icon={ClipboardList} tone="navy" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["Assigned leads", paths.leads],
          ["Follow-ups", paths.followups],
          ["Course Finder", paths.courseFinder],
          ["Shortlist", "/portal/counsellor/shortlist"],
          ["Appointments", "/portal/counsellor/appointments"],
          ["Interview prep", "/portal/counsellor/interview-prep"],
          ["WhatsApp", "/portal/counsellor/whatsapp"],
          ["Applications", "/portal/counsellor/applications"],
          ["SOP builder", "/portal/counsellor/sop"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
