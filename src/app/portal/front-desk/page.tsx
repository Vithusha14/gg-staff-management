import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Users } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { colomboDate } from "@/lib/attendance/today";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Front Desk | Global Guidance" };
export const instant = false;

export default async function FrontDeskDashboard() {
  const profile = await requirePosition(["front_desk"]);
  const supabase = await createClient();
  const today = colomboDate();
  const dayStart = `${today}T00:00:00+05:30`;

  const [visitorsToday, onSite, appointments] = await Promise.all([
    supabase.from("office_visitors").select("id", { count: "exact", head: true }).gte("time_in", dayStart),
    supabase.from("office_visitors").select("id", { count: "exact", head: true }).is("time_out", null),
    supabase.from("office_appointments").select("id", { count: "exact", head: true }).eq("status", "scheduled").gte("scheduled_at", dayStart),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Front Desk"
        title="Reception Dashboard"
        description="Visitors, appointments, and authorized petty cash entries."
      />
      {visitorsToday.error ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Apply migration 20261215170000_phase3_ops_portal_tables.sql for visitor tables.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Visitors today" value={visitorsToday.count ?? 0} supportingText={today} icon={Users} tone="blue" />
        <MetricCard label="Currently on site" value={onSite.count ?? 0} supportingText="No check-out yet" icon={Users} tone="cyan" />
        <MetricCard label="Appointments today+" value={appointments.count ?? 0} supportingText="Scheduled" icon={CalendarDays} tone="navy" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["Visitor log", "/portal/front-desk/visitors"],
          ["Appointments", "/portal/front-desk/appointments"],
          ["Visitor history", "/portal/front-desk/history"],
          ["Lead Centre", "/staff/leads/centre"],
          ["Red Flags", "/staff/leads/red-flags"],
          ["Add Lead", "/staff/leads/new"],
          ["Petty cash", "/staff/petty-cash"],
          ["Daily report", "/portal/front-desk/reports"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400">
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
