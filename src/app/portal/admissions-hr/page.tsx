import { EmployeeOverview } from "@/components/portal/employee-overview";
import type { Metadata } from "next";
import Link from "next/link";
import {
  BookOpenCheck,
  CalendarCheck,
  CalendarClock,
  CircleAlert,
  Users,
} from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";
import { colomboDate } from "@/lib/attendance/today";
import { BLOCKED_STATUSES } from "@/lib/admissions/application-status";

export const metadata: Metadata = {
  title: "Head of Admissions / HR | Global Guidance",
};
export const instant = false;

export default async function AdmissionsHrDashboardPage() {
  const profile = await requirePosition(["head_admissions_hr"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const today = colomboDate();

  const [apps, blocked, staff, present, leavePending, flagged] = await Promise.all([
    supabase.from("student_applications").select("id", { count: "exact", head: true }),
    supabase
      .from("student_applications")
      .select("id", { count: "exact", head: true })
      .in("application_status", BLOCKED_STATUSES),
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
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("is_flagged", true),
  ]);

  return (
    <div className="space-y-6">
      <EmployeeOverview profile={profile} />
      <SectionHeading
        eyebrow="Admissions / HR Portal"
        title="Head of Admissions / HR"
        description="Admissions oversight and HR management in one position portal. Shared modules reuse your existing HR workspace."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          label="Applications"
          value={apps.error ? 0 : (apps.count ?? 0)}
          supportingText="All student applications"
          icon={BookOpenCheck}
          tone="blue"
        />
        <MetricCard
          label="Pending / blocked"
          value={blocked.error ? 0 : (blocked.count ?? 0)}
          supportingText="Docs pending, entry issues or closed"
          icon={CircleAlert}
          tone="navy"
        />
        <MetricCard
          label="Active employees"
          value={staff.count ?? 0}
          supportingText="Staff + HR Manager"
          icon={Users}
          tone="cyan"
        />
        <MetricCard
          label="Checked in today"
          value={present.count ?? 0}
          supportingText={today}
          icon={CalendarCheck}
          tone="blue"
        />
        <MetricCard
          label="Leave pending"
          value={leavePending.count ?? 0}
          supportingText="Awaiting review"
          icon={CalendarClock}
          tone="neutral"
        />
        <MetricCard
          label="Red-flag leads"
          value={flagged.count ?? 0}
          supportingText="Risk monitoring"
          icon={CircleAlert}
          tone="navy"
        />
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
          <h2 className="text-base font-bold">Admissions</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {[
              ["Applications overview", "/portal/admissions-hr/applications"],
              ["Pending / blocked files", "/portal/admissions-hr/blocked"],
              ["Student pipeline", "/portal/admissions-hr/pipeline"],
              ["Counsellor assignment (Lead Centre)", paths.leads],
              ["Course Finder", paths.courseFinder],
            ].map(([label, href]) => (
              <li key={label}>
                <Link href={href} className="font-semibold text-sky-700 hover:underline dark:text-sky-300">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
          <h2 className="text-base font-bold">HR</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {[
              ["Employees", paths.staff],
              ["Attendance oversight", paths.attendance],
              ["Leave approvals", paths.leave],
              ["Training management", paths.training],
              ["SOP builder & review", "/portal/admissions-hr/sop"],
              ["Payment overview", "/portal/admissions-hr/payments"],
              ["Policies / documents", "/hr/policies"],
              ["Team reports", paths.reports],
              ["Daily work reports", paths.dailyReports],
              ["Staff performance", paths.performance],
            ].map(([label, href]) => (
              <li key={label}>
                <Link href={href} className="font-semibold text-sky-700 hover:underline dark:text-sky-300">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
