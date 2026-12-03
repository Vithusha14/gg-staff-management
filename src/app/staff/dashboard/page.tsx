import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarDays,
  ClipboardList,
  ListTodo,
  Bell,
} from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Staff Dashboard | Global Guidance",
};

export default async function StaffDashboardPage() {
  const profile = await requireRole("staff");
  const supabase = await createClient();
  const [leads, tasks, leave, notifications] = await Promise.all([
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("assigned_to", profile.id),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("assigned_to", profile.id)
      .in("status", ["todo", "in_progress", "blocked"]),
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .eq("employee_id", profile.id)
      .in("status", ["pending_hr", "pending_admin"]),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .is("read_at", null),
  ]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Team workspace"
        title={`Welcome, ${profile.fullName}`}
        description="Your assigned work and personal employee activity at a glance."
      />
      {[leads.error, tasks.error, leave.error, notifications.error].some(Boolean) ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Some of your dashboard information could not be loaded. Refresh the
          page or contact HR if this continues.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="My assigned leads"
          value={leads.error ? "—" : leads.count ?? 0}
          supportingText="Leads assigned to your account"
          icon={ClipboardList}
          tone="blue"
        />
        <MetricCard
          label="Open tasks"
          value={tasks.error ? "—" : tasks.count ?? 0}
          supportingText="Tasks assigned to you"
          icon={ListTodo}
          tone="cyan"
        />
        <MetricCard
          label="Pending leave requests"
          value={leave.error ? "—" : leave.count ?? 0}
          supportingText="Awaiting HR or Admin review"
          icon={CalendarDays}
          tone="neutral"
        />
        <MetricCard
          label="Unread notifications"
          value={notifications.error ? "—" : notifications.count ?? 0}
          supportingText="Notifications not yet read"
          icon={Bell}
          tone="navy"
        />
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-slate-900">Quick access</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          {[
            ["My leads", "/staff/leads"],
            ["My follow-ups", "/staff/follow-ups"],
            ["My tasks", "/staff/tasks"],
            ["My leave", "/staff/leave"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
