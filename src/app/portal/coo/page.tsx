import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Users,
  Wallet,
} from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";
import { colomboDate } from "@/lib/attendance/today";

export const metadata: Metadata = {
  title: "COO Portal | Global Guidance",
};
export const instant = false;

export default async function CooDashboardPage() {
  const profile = await requirePosition(["coo"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const today = colomboDate();

  const [staff, present, leavePending, tasksOpen, pettyPending] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .in("role", ["staff", "hr_manager"])
      .eq("employment_status", "active"),
    supabase
      .from("attendance")
      .select("id", { count: "exact", head: true })
      .eq("work_date", today)
      .not("check_in_at", "is", null),
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending_hr", "pending_admin"]),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["todo", "in_progress", "blocked"])
      .or(`assigned_to.eq.${profile.id},created_by.eq.${profile.id}`),
    supabase
      .from("petty_cash")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="COO Portal"
        title="Daily Operations Dashboard"
        description="Day-to-day operations, staff oversight and pending approvals. Shared employee modules open inside this portal."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Active employees"
          value={staff.count ?? 0}
          supportingText="Staff + HR Manager"
          icon={Users}
          tone="blue"
        />
        <MetricCard
          label="Checked in today"
          value={present.count ?? 0}
          supportingText={today}
          icon={CalendarCheck}
          tone="cyan"
        />
        <MetricCard
          label="Leave pending"
          value={leavePending.count ?? 0}
          supportingText="HR or Admin review"
          icon={CalendarClock}
          tone="navy"
        />
        <MetricCard
          label="Open tasks"
          value={tasksOpen.count ?? 0}
          supportingText="Company-wide"
          icon={ClipboardList}
          tone="neutral"
        />
        <MetricCard
          label="Petty cash pending"
          value={pettyPending.error ? 0 : (pettyPending.count ?? 0)}
          supportingText="Expense approvals"
          icon={Wallet}
          tone="blue"
        />
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
          <h2 className="text-base font-bold">Operations shortcuts</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {[
              ["Employee management", paths.staff],
              ["Attendance oversight", paths.attendance],
              ["Leave approvals", paths.leave],
              ["Staff performance", paths.performance],
              ["Reports & analytics", paths.reports],
              ["Petty cash", "/portal/coo/petty-cash"],
              ["Operational tasks", "/portal/coo/operations"],
              ["Process compliance", "/portal/coo/compliance"],
            ].map(([label, href]) => (
              <li key={label}>
                <Link href={href} className="font-semibold text-sky-700 hover:underline dark:text-sky-300">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
          <h2 className="text-base font-bold">Management notes</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--text-secondary)]">
            Payroll overview and commission tracking pages are available in this portal.
            Commission ledger and Admin finance modules are live after the Phase 5
            migration. Marketing campaigns remain in the Marketing portal.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/portal/coo/payroll"
              className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-semibold hover:border-sky-400"
            >
              Payroll overview
            </Link>
            <Link
              href="/portal/coo/commission"
              className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-semibold hover:border-sky-400"
            >
              Commission tracking
            </Link>
            <Link
              href="/portal/coo/marketing"
              className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-semibold hover:border-sky-400"
            >
              Marketing oversight
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
