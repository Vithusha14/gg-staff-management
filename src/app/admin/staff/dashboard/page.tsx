import type { Metadata } from "next";
import Link from "next/link";
import { UsersRound } from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { clock, dayKey, loadStaffDay } from "@/lib/staff-activity";

export const instant = false;

export const metadata: Metadata = {
  title: "Staff Dashboard | Global Guidance",
};

const card =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60";

function presenceBadge(status: string | null | undefined) {
  const value = (status || "available").toLowerCase();
  if (value === "break" || value === "lunch") {
    return "rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold capitalize text-amber-300";
  }
  if (value === "checked_out") {
    return "rounded-full bg-rose-500/15 px-2 py-0.5 text-xs font-semibold capitalize text-rose-300";
  }
  if (value === "available") {
    return "rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold capitalize text-emerald-300";
  }
  return "rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-semibold capitalize text-sky-300";
}

export default async function AdminStaffDashboardPage() {
  await requireRole("admin");
  const today = dayKey(new Date());
  const [data, presenceRes] = await Promise.all([
    loadStaffDay(today),
    (async () => {
      const supabase = await createClient();
      return supabase.from("staff_presence").select("user_id, work_status, branch, updated_at");
    })(),
  ]);

  const presenceById = new Map(
    ((presenceRes.data ?? []) as Array<{ user_id: string; work_status: string; branch: string }>).map(
      (p) => [p.user_id, p],
    ),
  );
  const onBreak = ((presenceRes.data ?? []) as Array<{ work_status: string }>).filter((p) =>
    ["break", "lunch"].includes(p.work_status),
  ).length;

  const staffCount = data.staff.filter((s) => s.roleKey === "staff").length;
  const hrCount = data.staff.filter((s) => s.roleKey === "hr_manager").length;
  const inactive = data.staff.filter((s) =>
    ["inactive", "terminated"].includes((s.status ?? "").toLowerCase()),
  ).length;
  const byId = new Map(data.records.map((r) => [r.staff.id, r]));

  const today_ = [
    { label: "Checked in", value: `${data.counts.checkedIn}/${data.counts.expected}`, tone: "border-t-emerald-500" },
    { label: "On break / lunch", value: String(onBreak), tone: "border-t-amber-500" },
    { label: "Reports filed", value: String(data.counts.submitted), tone: "border-t-violet-500" },
    { label: "Not checked in", value: String(data.notCheckedIn.length), tone: "border-t-rose-500" },
  ];

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="People operations"
        title="Staff dashboard"
        description="Team overview and today's attendance and reporting status."
      />

      {data.loadFailed ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          Staff metrics could not be loaded. Refresh the page or contact an administrator if this continues.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard label="Staff members" value={staffCount} supportingText="Profiles with the staff role" icon={UsersRound} tone="blue" />
            <MetricCard label="HR managers" value={hrCount} supportingText="Profiles with the HR Manager role" icon={UsersRound} tone="cyan" />
            <MetricCard label="Inactive or terminated" value={inactive} supportingText="Non-admin profiles requiring review" icon={UsersRound} tone="neutral" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {today_.map((s) => (
              <div key={s.label} className={`${card} border-t-2 px-5 py-4 ${s.tone}`}>
                <p className="text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{s.value}</p>
                <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">{s.label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Today</p>
              </div>
            ))}
          </div>

          <section className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Team today</h2>
              <Link href="/admin/staff/activity" className="text-sm font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400">
                View all reports
              </Link>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-4 font-semibold">Staff</th>
                    <th className="py-2 pr-4 font-semibold">Role</th>
                    <th className="py-2 pr-4 font-semibold">Live status</th>
                    <th className="py-2 pr-4 font-semibold">Branch</th>
                    <th className="py-2 pr-4 font-semibold">Check-in</th>
                    <th className="py-2 pr-4 font-semibold">Tasks</th>
                    <th className="py-2 font-semibold">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.staff.map((s) => {
                    const r = byId.get(s.id);
                    const presence = presenceById.get(s.id);
                    return (
                      <tr key={s.id}>
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">{s.name}</td>
                        <td className="py-3 pr-4 capitalize text-slate-600 dark:text-slate-300">{s.role}</td>
                        <td className="py-3 pr-4">
                          <span className={presenceBadge(presence?.work_status)}>
                            {(presence?.work_status || "available").replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">
                          {presence?.branch || "Colombo"}
                        </td>
                        <td className="py-3 pr-4 tabular-nums text-slate-600 dark:text-slate-300">
                          {r ? (
                            <>
                              {clock(r.checkInAt)}
                              {r.isLate ? <span className="ml-2 text-xs font-semibold text-rose-600">Late</span> : null}
                            </>
                          ) : (
                            <span className="text-slate-400">Not in</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 tabular-nums text-slate-600 dark:text-slate-300">
                          {r ? (r.total > 0 ? `${r.completed}/${r.total}` : `${r.doneTasks.length} done`) : "-"}
                        </td>
                        <td className="py-3">
                          {r?.submittedAt ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                              Filed {clock(r.submittedAt)}
                            </span>
                          ) : r ? (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                              Pending
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}