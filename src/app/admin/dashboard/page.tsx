import type { Metadata } from "next";
import Link from "next/link";
import {
  ClipboardList,
  FileClock,
  UsersRound,
  Wallet,
} from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Admin Dashboard | Global Guidance",
};

export default async function AdminDashboardPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [people, leads, tasks, leave] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .neq("role", "admin"),
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["todo", "in_progress", "blocked"]),
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending_hr", "pending_admin"]),
  ]);
  const failures = [
    people.error,
    leads.error,
    tasks.error,
    leave.error,
  ].some(Boolean);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Organization overview"
        title="Admin Dashboard"
        description="A live snapshot of team, lead, task, and leave records available to your Admin role."
      />
      {failures ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          One or more dashboard metrics could not be loaded. Refresh the page or
          review the database policies.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Team profiles"
            value={people.count ?? 0}
            supportingText="Non-admin employee profiles"
            icon={UsersRound}
            tone="blue"
          />
          <MetricCard
            label="Lead records"
            value={leads.count ?? 0}
            supportingText="All leads available to Admin"
            icon={ClipboardList}
            tone="cyan"
          />
          <MetricCard
            label="Open tasks"
            value={tasks.count ?? 0}
            supportingText="To do, in progress, or blocked"
            icon={FileClock}
            tone="navy"
          />
          <MetricCard
            label="Pending leave"
            value={leave.count ?? 0}
            supportingText="Awaiting HR or Admin review"
            icon={Wallet}
            tone="neutral"
          />
        </div>
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-slate-900">Quick access</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          {[
            ["Manage staff", "/admin/staff"],
            ["Lead centre", "/admin/leads"],
            ["Lead distribution", "/admin/leads/distribution"],
            ["Review leave", "/admin/leave"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-900"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
