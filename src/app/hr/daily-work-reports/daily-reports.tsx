// src/app/hr/daily-reports/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";
import { ReportReviewActions } from "./report-review-actions";

export const metadata: Metadata = {
  title: "Daily Reports | Global Guidance",
};

const TZ = "Asia/Colombo";
const DECLARATIONS: Record<string, string> = {
  all_done: "All done",
  partial: "Partial",
  not_filed: "Not filed",
};
const MODES: Record<string, string> = {
  office: "Office",
  remote: "Remote",
  field: "Field",
  half_day: "Half day",
  sick: "Sick leave",
};

type Row = {
  id: string;
  user_id: string;
  work_date: string;
  check_in_at: string;
  check_out_at: string | null;
  work_mode: string;
  mood: number | null;
  focus: string | null;
  is_late: boolean;
  eod_summary: string | null;
  eod_incomplete: string | null;
  eod_incomplete_reason: string | null;
  eod_completion: number | null;
  eod_leads_contacted: number | null;
  eod_registrations: number | null;
  eod_offers: number | null;
  eod_blockers: string | null;
  eod_tomorrow: string | null;
  eod_declaration: string | null;
  eod_status: string;
  eod_submitted_at: string | null;
  eod_reviewed_by: string | null;
  eod_reviewed_at: string | null;
  eod_review_comment: string | null;
  eod_review_history: unknown;
  eod_total_tasks: number;
  eod_completed_tasks: number;
  eod_in_progress_tasks: number;
  eod_pending_tasks: number;
  eod_overdue_tasks: number;
};

const time = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false })
    : "-";

export default async function DailyReportsPage({
  searchParams,
  role = "hr_manager",
}: {
  searchParams: Promise<{ date?: string; status?: string; staff?: string; period?: string }>;
  role?: Extract<AppRole, "hr_manager" | "admin">;
}) {
  await requireRole(role);
  const { date, status, staff, period } = await searchParams;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const selectedDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const selectedPeriod = ["today", "yesterday", "week", "month", "custom"].includes(period ?? "") ? period! : "today";
  const shiftDay = (value: string, days: number) => {
    const result = new Date(`${value}T12:00:00+05:30`);
    result.setDate(result.getDate() + days);
    return result.toLocaleDateString("en-CA", { timeZone: TZ });
  };
  const monthStart = `${today.slice(0, 7)}-01`;
  const [year, month] = today.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const weekStart = shiftDay(today, -((new Date(`${today}T12:00:00+05:30`).getDay() + 6) % 7));
  const periodRange = {
    today: [today, today],
    yesterday: [shiftDay(today, -1), shiftDay(today, -1)],
    week: [weekStart, shiftDay(weekStart, 6)],
    month: [monthStart, monthEnd],
    custom: [selectedDate, selectedDate],
  }[selectedPeriod];
  const [rangeStart, rangeEnd] = periodRange ?? [selectedDate, selectedDate];

  const supabase = await createClient();
  let query = supabase
    .from("staff_daily_attendance")
    .select("*")
    .gte("work_date", rangeStart)
    .lte("work_date", rangeEnd)
    .order("check_in_at", { ascending: true });
  const validStatuses = ["draft", "submitted", "under_review", "reviewed", "revision_requested"];
  const selectedStatus = validStatuses.includes(status ?? "") ? status! : "";
  if (selectedStatus) query = query.eq("eod_status", selectedStatus);
  const { data, error } = await query;
  const rows = (data ?? []) as Row[];

  const ids = rows.map((r) => r.user_id);
  const { data: people } = ids.length
    ? await supabase.from("profiles").select("id, first_name, last_name, department").in("id", ids)
    : { data: [] as { id: string; first_name: string | null; last_name: string | null; department: string | null }[] };
  const names = new Map((people ?? []).map((p) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(" ") || "Unknown"]));
  const departments = new Map((people ?? []).map((p) => [p.id, p.department ?? "Not set"]));
  const employees = new Map((people ?? []).map((p) => [p.id, p.id.slice(0, 8)]));

  const reportRows = rows.filter((r) => {
    const matchesStaff = !staff || (names.get(r.user_id) ?? "").toLocaleLowerCase().includes(staff.toLocaleLowerCase());
    return matchesStaff;
  });
  const submitted = rows.filter((r) => ["submitted", "under_review", "reviewed"].includes(r.eod_status));
  const late = rows.filter((r) => r.is_late).length;
  const avg = submitted.length
    ? Math.round(submitted.reduce((s, r) => s + (r.eod_completion ?? 0), 0) / submitted.length)
    : null;

  const card =
    "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60";

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Attendance"
        title="Daily Work Reports"
        description="Review staff submissions, attendance, task completion, and requested corrections."
      />

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="period" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Period</label>
          <select id="period" name="period" defaultValue={selectedPeriod} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
            <option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This week</option><option value="month">This month</option><option value="custom">Custom date</option>
          </select>
        </div>
        <div>
          <label htmlFor="date" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Date
          </label>
          <input
            id="date"
            name="date"
            type="date"
            defaultValue={selectedDate}
            disabled={selectedPeriod !== "custom"}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div>
          <label htmlFor="status" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Submission status</label>
          <select id="status" name="status" defaultValue={selectedStatus} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
            <option value="">All statuses</option>
            {validStatuses.map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="staff" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Staff member</label>
          <input id="staff" name="staff" defaultValue={staff ?? ""} placeholder="Search name" className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-600"
        >
          View reports
        </button>
      </form>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          Reports could not be loaded. Check that setup.sql and hr-access.sql have been run.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Checked in", rows.length],
          ["Late arrivals", late],
          ["Reports submitted", submitted.length],
          ["Average completion", avg === null ? "-" : `${avg}%`],
        ].map(([k, v]) => (
          <div key={String(k)} className={card}>
            <p className="text-xs text-slate-500 dark:text-slate-400">{k}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{v}</p>
          </div>
        ))}
      </div>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {rangeStart === rangeEnd ? new Date(`${rangeStart}T12:00:00+05:30`).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }) : `${rangeStart} - ${rangeEnd}`}
        </h2>

        {reportRows.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No staff have checked in on this date.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[720px]">
              <div className="grid grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))] gap-4 border-b border-slate-200 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span>Staff</span>
                <span>In</span>
                <span>Out</span>
                <span>Mode</span>
                <span>Completion</span>
                <span>Declaration</span>
              </div>
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {reportRows.map((r) => (
                  <li key={r.id} className="py-3">
                    <details>
                      <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))] items-center gap-4 text-sm [&::-webkit-details-marker]:hidden">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {names.get(r.user_id) ?? "Unknown"}
                          <span className="block text-xs font-normal text-slate-500">Employee {employees.get(r.user_id) ?? "-"} · {departments.get(r.user_id) ?? "Not set"}</span>
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {time(r.check_in_at)}
                          {r.is_late ? <span className="ml-1 text-xs font-semibold text-red-600">Late</span> : null}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {r.check_out_at ? time(r.check_out_at) : <span className="text-amber-600">Pending</span>}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">{MODES[r.work_mode] ?? r.work_mode}</span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {r.eod_completion != null ? `${r.eod_completion}%` : "-"}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          <span className="rounded-full bg-sky-100 px-2 py-1 text-xs font-semibold capitalize text-sky-800">{(r.eod_status ?? "draft").replaceAll("_", " ")}</span>
                        </span>
                      </summary>

                      <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                        <Link href={`/${role === "admin" ? "admin" : "hr"}/daily-work-reports/${r.id}`} className="inline-flex rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-600">Open report details</Link>
                        <dl className="grid gap-4 text-sm sm:grid-cols-4">
                          {[
                            ["Report date", r.work_date ?? "-"],
                            ["Employee ID", employees.get(r.user_id) ?? "-"],
                            ["Department", departments.get(r.user_id) ?? "Not set"],
                            ["Report status", (r.eod_status ?? "draft").replaceAll("_", " ")],
                            ["Submitted at", r.eod_submitted_at ? time(r.eod_submitted_at) : "Not submitted"],
                            ["Declaration", r.eod_declaration ? DECLARATIONS[r.eod_declaration] ?? r.eod_declaration : "-"],
                            ["Total tasks", r.eod_total_tasks ?? 0],
                            ["Completed tasks", r.eod_completed_tasks ?? 0],
                            ["In progress", r.eod_in_progress_tasks ?? 0],
                            ["Pending tasks", r.eod_pending_tasks ?? 0],
                            ["Overdue tasks", r.eod_overdue_tasks ?? 0],
                            ["Mood", r.mood ? `${r.mood} of 5` : "-"],
                            ["Leads contacted", r.eod_leads_contacted ?? "-"],
                            ["Registrations", r.eod_registrations ?? "-"],
                            ["Offers / CAS / COE", r.eod_offers ?? "-"],
                          ].map(([k, v]) => (
                            <div key={String(k)}>
                              <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
                              <dd className="font-semibold text-slate-900 dark:text-slate-100">{v}</dd>
                            </div>
                          ))}
                        </dl>
                        {[
                          ["Main focus", r.focus],
                          ["Completed today", r.eod_summary],
                          ["Not completed", r.eod_incomplete],
                          ["Reason", r.eod_incomplete_reason],
                          ["Escalations and issues", r.eod_blockers],
                          ["Tomorrow's priorities", r.eod_tomorrow],
                        ]
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <div key={String(k)}>
                              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{k}</p>
                              <p className="whitespace-pre-line text-sm text-slate-800 dark:text-slate-200">{v}</p>
                            </div>
                          ))}
                        {!r.check_out_at ? (
                          <p className="text-sm text-amber-700 dark:text-amber-300">
                            The evening report has not been submitted yet.
                          </p>
                        ) : null}
                        {r.eod_review_comment ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">Latest review comment: {r.eod_review_comment}</p> : null}
                        {Array.isArray(r.eod_review_history) && r.eod_review_history.length ? (
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Review history</p>
                            <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-300">
                              {r.eod_review_history.map((event, index) => {
                                const item = event as { status?: string; reviewed_at?: string; comment?: string };
                                return <li key={`${r.id}-review-${index}`}>{item.status?.replaceAll("_", " ")} · {item.reviewed_at ? time(item.reviewed_at) : ""}{item.comment ? ` - ${item.comment}` : ""}</li>;
                              })}
                            </ul>
                          </div>
                        ) : null}
                        {role === "hr_manager" || role === "admin" ? (r.eod_status === "submitted" || r.eod_status === "under_review") ? <ReportReviewActions reportId={r.id} /> : null : null}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
