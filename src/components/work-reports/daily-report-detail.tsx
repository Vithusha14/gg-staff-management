import { notFound } from "next/navigation";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { HistoryBackButton } from "@/components/navigation/history-back";
import { ReportReviewActions } from "@/app/hr/daily-work-reports/report-review-actions";
import { requireRole } from "@/lib/auth/server";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

const TZ = "Asia/Colombo";
const time = (value: string | null) => value ? new Date(value).toLocaleString("en-LK", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" }) : "-";

export async function DailyReportDetail({ id, role }: { id: string; role: Extract<AppRole, "hr_manager" | "admin"> }) {
  await requireRole(role);
  const supabase = await createClient();
  const { data: report, error } = await supabase.from("staff_daily_attendance").select("*").eq("id", id).maybeSingle();
  if (error || !report) notFound();
  const { data: staff } = await supabase.from("profiles").select("first_name, last_name, department").eq("id", report.user_id).maybeSingle();
  const name = [staff?.first_name, staff?.last_name].filter(Boolean).join(" ") || "Staff member";
  const fields: [string, string | number | null | undefined][] = [
    ["Report date", report.work_date], ["Employee ID", String(report.user_id).slice(0, 8)], ["Department", staff?.department ?? "Not set"],
    ["Status", String(report.eod_status ?? "draft").replaceAll("_", " ")], ["Submitted", time(report.eod_submitted_at)],
    ["Check in", time(report.check_in_at)], ["Check out", time(report.check_out_at)], ["Work mode", report.work_mode],
    ["Total tasks", report.eod_total_tasks ?? 0], ["Completed tasks", report.eod_completed_tasks ?? 0],
    ["In progress", report.eod_in_progress_tasks ?? 0], ["Pending tasks", report.eod_pending_tasks ?? 0],
    ["Overdue tasks", report.eod_overdue_tasks ?? 0], ["Completion", report.eod_completion == null ? "-" : `${report.eod_completion}%`],
    ["Leads contacted", report.eod_leads_contacted ?? 0], ["Registrations", report.eod_registrations ?? 0], ["Offers / CAS / COE", report.eod_offers ?? 0],
  ];
  const sections: [string, string | null][] = [
    ["Daily work summary", report.eod_summary], ["Completed tasks", report.eod_summary],
    ["Pending tasks", report.eod_incomplete], ["Incomplete task reasons", report.eod_incomplete_reason],
    ["Challenges and blockers", report.eod_blockers], ["Tomorrow's priorities", report.eod_tomorrow],
    ["Latest review comment", report.eod_review_comment],
  ];
  const basePath = role === "admin" ? "/admin/daily-work-reports" : "/hr/daily-work-reports";

  return (
    <div className="space-y-6">
      <HistoryBackButton
        fallbackHref={basePath}
        className="text-sm font-semibold text-sky-700 hover:underline dark:text-sky-300"
      >
        ← Back to daily reports
      </HistoryBackButton>
      <SectionHeading eyebrow="Daily work report" title={name} description={`Detailed report for ${report.work_date}.`} />
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <h2 className="font-bold text-slate-900 dark:text-slate-100">Attendance and task summary</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{fields.map(([label, value]) => <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-semibold capitalize text-slate-900 dark:text-slate-100">{value ?? "-"}</dd></div>)}</dl>
      </section>
      {sections.map(([title, value]) => value ? <section key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60"><h2 className="font-bold text-slate-900 dark:text-slate-100">{title}</h2><p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700 dark:text-slate-300">{value}</p></section> : null)}
      {Array.isArray(report.eod_review_history) && report.eod_review_history.length ? <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60"><h2 className="font-bold">Review history</h2><ul className="mt-3 space-y-2">{report.eod_review_history.map((event: { status?: string; reviewed_at?: string; comment?: string }, index: number) => <li key={index} className="text-sm">{event.status?.replaceAll("_", " ")} · {time(event.reviewed_at ?? null)}{event.comment ? ` - ${event.comment}` : ""}</li>)}</ul></section> : null}
      {["submitted", "under_review"].includes(String(report.eod_status)) ? <ReportReviewActions reportId={report.id} /> : null}
    </div>
  );
}
