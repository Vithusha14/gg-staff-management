import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  CheckSquare,
  ClipboardList,
  FileClock,
  Flag,
  GitBranch,
  UsersRound,
  Wallet,
} from "lucide-react";

import { MetricCard } from "@/components/dashboard/metric-card";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { colomboDate } from "@/lib/attendance/today";
import { requireRole } from "@/lib/auth/server";
import { POSITION_CATALOG } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Admin Dashboard | Global Guidance",
};

type StageRow = { pipeline_stage: string | null };

export default async function AdminDashboardPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [
    people,
    leads,
    tasks,
    leave,
    leaveAdmin,
    pettyCash,
    redFlags,
    stagesRes,
    commissionRows,
    revenueRows,
    ceoApprovals,
    uniCount,
    positionRows,
    eodMissing,
  ] = await Promise.all([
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
    supabase
      .from("leave_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_admin"),
    supabase
      .from("petty_cash")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("is_flagged", true),
    supabase.from("leads").select("pipeline_stage"),
    supabase.from("commission_entries").select("expected_amount, received_amount"),
    supabase.from("finance_revenue_entries").select("amount"),
    supabase
      .from("ceo_approval_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase.from("universities").select("id", { count: "exact", head: true }),
    supabase
      .from("profiles")
      .select("id, role, position_code")
      .in("role", ["admin", "hr_manager", "staff"])
      .eq("employment_status", "active"),
    supabase
      .from("daily_work_reports")
      .select("employee_id")
      .eq("report_date", colomboDate()),
  ]);

  const positionCounts = new Map<string, number>();
  let unassignedPositions = 0;
  for (const row of positionRows.data ?? []) {
    const code = row.position_code ? String(row.position_code) : "";
    if (!code) unassignedPositions += 1;
    else positionCounts.set(code, (positionCounts.get(code) ?? 0) + 1);
  }
  const eodSubmittedToday = new Set((eodMissing.data ?? []).map((r) => String(r.employee_id)));
  const eodOutstanding = eodMissing.error
    ? null
    : (positionRows.data ?? []).filter(
        (r) => r.role !== "admin" && !eodSubmittedToday.has(String(r.id)),
      ).length;

  const commissionExpected = (commissionRows.data ?? []).reduce(
    (sum, r) => sum + Number(r.expected_amount ?? 0),
    0,
  );
  const commissionReceived = (commissionRows.data ?? []).reduce(
    (sum, r) => sum + Number(r.received_amount ?? 0),
    0,
  );
  const revenueTotal = (revenueRows.data ?? []).reduce(
    (sum, r) => sum + Number(r.amount ?? 0),
    0,
  );
  const financeReady = !commissionRows.error && !revenueRows.error;

  const failures = [
    people.error,
    leads.error,
    tasks.error,
    leave.error,
  ].some(Boolean);

  const stageCounts = new Map<string, number>();
  for (const row of (stagesRes.data ?? []) as StageRow[]) {
    const key = row.pipeline_stage?.trim() || "unspecified";
    stageCounts.set(key, (stageCounts.get(key) ?? 0) + 1);
  }
  const pipelineRows = [...stageCounts.entries()].sort((a, b) => b[1] - a[1]);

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
            ["Password requests", "/admin/staff/password-requests"],
            ["Lead centre", "/admin/leads"],
            ["Lead distribution", "/admin/leads/distribution"],
            ["Review leave", "/admin/leave"],
            ["Positions & permissions", "/admin/positions"],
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

      {/* Additive CEO overview — does not replace existing widgets */}
      <section className="space-y-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Founder &amp; CEO
          </p>
          <h2 className="mt-1 text-lg font-bold text-slate-900">
            Company oversight snapshot
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Extra CEO visibility: approvals, risks, pipeline, and Phase 5 finance
            masters — additive only.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            href="/admin/leave"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Final leave approvals
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                  {leaveAdmin.error ? "—" : (leaveAdmin.count ?? 0)}
                </p>
              </div>
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-amber-500/15 text-amber-700">
                <CheckSquare className="size-5" aria-hidden />
              </span>
            </div>
          </Link>

          <Link
            href="/admin/petty-cash"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Expense approvals
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                  {pettyCash.error ? "—" : (pettyCash.count ?? 0)}
                </p>
              </div>
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700">
                <Wallet className="size-5" aria-hidden />
              </span>
            </div>
          </Link>

          <Link
            href="/admin/leads/red-flags"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Red flags &amp; risks
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                  {redFlags.error ? "—" : (redFlags.count ?? 0)}
                </p>
              </div>
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-rose-500/15 text-rose-700">
                <Flag className="size-5" aria-hidden />
              </span>
            </div>
          </Link>

          <Link
            href="/admin/leads/pipeline"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Pipeline stages
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                  {stagesRes.error ? "—" : pipelineRows.length}
                </p>
                <p className="mt-1 text-xs text-slate-500">Active stage buckets</p>
              </div>
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-sky-500/15 text-sky-700">
                <GitBranch className="size-5" aria-hidden />
              </span>
            </div>
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            href="/admin/finance/commission"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Commission received
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {financeReady ? `LKR ${commissionReceived.toLocaleString("en-LK")}` : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Expected LKR {financeReady ? commissionExpected.toLocaleString("en-LK") : "—"}
            </p>
          </Link>
          <Link
            href="/admin/finance/revenue"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Revenue logged
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {financeReady ? `LKR ${revenueTotal.toLocaleString("en-LK")}` : "—"}
            </p>
          </Link>
          <Link
            href="/admin/finance/approvals"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Pending CEO approvals
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {ceoApprovals.error ? "—" : (ceoApprovals.count ?? 0)}
            </p>
          </Link>
          <Link
            href="/admin/universities"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Universities
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {uniCount.error ? "—" : (uniCount.count ?? 0)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Master catalogue</p>
          </Link>
        </div>

        <section
          aria-label="Team by position"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Team by position</h2>
              <p className="mt-1 text-xs text-slate-500">
                Active employees per official position
                {unassignedPositions > 0 ? ` · ${unassignedPositions} without a position` : ""}
                {eodOutstanding !== null ? ` · ${eodOutstanding} EOD reports outstanding today` : ""}
              </p>
            </div>
            <Link href="/admin/positions" className="text-xs font-bold text-sky-700 hover:underline">
              Manage positions
            </Link>
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {POSITION_CATALOG.map((p) => (
              <li
                key={p.code}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                  <p className="truncate text-xs text-slate-500">{p.department}</p>
                </div>
                <span className="text-xl font-bold tabular-nums text-slate-900">
                  {positionRows.error ? "—" : (positionCounts.get(p.code) ?? 0)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">
                Company-wide pipeline
              </h3>
              <Link
                href="/admin/leads/pipeline"
                className="text-xs font-semibold text-sky-700 hover:underline"
              >
                Open pipeline
              </Link>
            </div>
            {stagesRes.error ? (
              <p className="mt-4 text-sm text-slate-500">
                Pipeline stage counts could not be loaded.
              </p>
            ) : pipelineRows.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No lead pipeline data yet.</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {pipelineRows.slice(0, 8).map(([stage, count]) => (
                  <li
                    key={stage}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="capitalize text-slate-700">
                      {stage.replace(/_/g, " ")}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="text-sm font-bold text-slate-900">CEO shortcuts</h3>
            <ul className="mt-4 space-y-2 text-sm">
              {[
                ["Finance overview", "/admin/finance"],
                ["Commission ledger", "/admin/finance/commission"],
                ["Payroll overview", "/admin/finance/payroll"],
                ["Student applications", "/admin/student-applications"],
                ["Reports & analytics", "/admin/reports"],
                ["Staff follow-up", "/admin/staff/follow-up"],
                ["Staff day activity", "/admin/staff/dashboard"],
                ["Audit activity", "/admin/hr/activity"],
                ["Strategic planner", "/admin/planner"],
                ["Positions & permissions", "/admin/positions"],
              ].map(([label, href]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="font-semibold text-sky-800 hover:underline"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
            {!financeReady ? (
              <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-950">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>
                  Apply migration{" "}
                  <code className="font-mono">20261215190000_universities_courses_applications_finance.sql</code>{" "}
                  to activate finance widgets.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
