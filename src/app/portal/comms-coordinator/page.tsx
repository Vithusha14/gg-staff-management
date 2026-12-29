import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { FileText, ListTodo, MessageSquare } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { emailPath } from "@/lib/positions/paths";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Comms Coordinator | Global Guidance" };
export const instant = false;

export default async function CommsCoordinatorDashboard() {
  const profile = await requirePosition(["comms_coordinator"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const [tasks, docs, appointments] = await Promise.all([
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("assigned_to", profile.id).in("status", ["todo", "in_progress", "blocked"]),
    supabase.from("company_document_registry").select("id", { count: "exact", head: true }),
    supabase.from("office_appointments").select("id", { count: "exact", head: true }).eq("status", "scheduled"),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Communications & Executive Coordinator"
        title="Daily Operations"
        description="Key tasks, meetings, email/comms governance and confidential document control."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="My open tasks" value={tasks.count ?? 0} supportingText="Assigned to you" icon={ListTodo} tone="blue" />
        <MetricCard label="Document registry" value={docs.error ? 0 : (docs.count ?? 0)} supportingText="Confidentiality tracked" icon={FileText} tone="cyan" />
        <MetricCard label="Scheduled meetings" value={appointments.error ? 0 : (appointments.count ?? 0)} supportingText="Appointments" icon={MessageSquare} tone="navy" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["My tasks", paths.taskBoard],
          ["Communication Centre", paths.communications],
          ["Email", emailPath(profile)],
          ["Meetings", "/portal/comms-coordinator/meetings"],
          ["Document registry", "/portal/comms-coordinator/documents"],
          ["Daily report", "/portal/comms-coordinator/reports"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
