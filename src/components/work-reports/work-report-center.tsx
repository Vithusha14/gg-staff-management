import Link from "next/link";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { WorkReportForm, WorkReportReviewForm } from "@/components/work-reports/work-report-forms";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

const TZ = "Asia/Colombo";
const SENT_STATUSES = new Set(["submitted", "under_review", "reviewed", "revision_requested"]);
const STATUS_LABEL: Record<string, string> = {
  submitted: "Sent to HR & Admin",
  under_review: "Under review",
  reviewed: "Reviewed",
  revision_requested: "Revision requested",
};

type SentReport = {
  id: string;
  work_date: string;
  eod_status: string | null;
  eod_submitted_at: string | null;
  eod_summary: string | null;
  eod_blockers: string | null;
  eod_tomorrow: string | null;
  eod_incomplete: string | null;
  eod_declaration: string | null;
  eod_completion: number | null;
  eod_reviewed_at: string | null;
  eod_review_comment: string | null;
  eod_total_tasks: number | null;
  eod_completed_tasks: number | null;
};

type WorkReport = {
  id: string;
  employee_id: string;
  report_date: string;
  work_summary: string;
  completed_work: string | null;
  blockers: string | null;
  next_day_plan: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
};

type ProfileName = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

function formatDay(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatWhen(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export async function WorkReportCenter({
  role,
  userId,
}: {
  role: Extract<AppRole, "hr_manager" | "staff">;
  userId: string;
}) {
  const supabase = await createClient();
  const [{ data, error }, sentResult] = await Promise.all([
    supabase
      .from("daily_work_reports")
      .select("id, employee_id, report_date, work_summary, completed_work, blockers, next_day_plan, reviewed_by, reviewed_at, review_notes")
      .eq("employee_id", userId)
      .order("report_date", { ascending: false })
      .limit(200),
    supabase
      .from("staff_daily_attendance")
      .select("id, work_date, eod_status, eod_submitted_at, eod_summary, eod_blockers, eod_tomorrow, eod_incomplete, eod_declaration, eod_completion, eod_reviewed_at, eod_review_comment, eod_total_tasks, eod_completed_tasks")
      .eq("user_id", userId)
      .order("work_date", { ascending: false })
      .limit(400),
  ]);
  const sentReports = ((sentResult.data ?? []) as SentReport[]).filter(
    (row) => SENT_STATUSES.has(String(row.eod_status ?? "")) || Boolean(row.eod_submitted_at),
  );
  const reports = (data ?? []) as WorkReport[];
  let names = new Map<string, string>();
  let loadError = Boolean(error || sentResult.error);

  if (!error && role === "hr_manager" && reports.length > 0) {
    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", [...new Set(reports.map((report) => report.employee_id))]);
    if (profilesError) {
      loadError = true;
    } else {
      names = new Map(
        ((profiles ?? []) as ProfileName[]).map((profile) => [
          profile.id,
          [profile.first_name, profile.last_name]
            .filter((name): name is string => Boolean(name?.trim()))
            .join(" ") || "Team member",
        ]),
      );
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Daily work"
        title={role === "staff" ? "My Work Reports" : "Daily Work Reports"}
        description={
          role === "staff"
            ? "Every work report you have sent to HR and Admin, newest first."
            : "Review reports submitted by Staff; content is immutable after submission."
        }
      />
      {role === "staff" ? <WorkReportForm /> : null}
      {role === "staff" ? (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Report history</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {sentReports.length} sent
            </p>
          </div>
          {sentReports.length === 0 && !sentResult.error ? (
            <EmptyState title="No reports sent yet" description="Reports you submit to HR and Admin will stay in this list." />
          ) : (
            <div className="space-y-3">
              {sentReports.map((report) => {
                const status = String(report.eod_status ?? "submitted");
                return (
                  <article key={report.id} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-[var(--text-primary)]">{formatDay(report.work_date)}</h3>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {report.eod_submitted_at ? `Sent ${formatWhen(report.eod_submitted_at)}` : "Sent to HR and Admin"}
                          {report.eod_completion != null ? ` · ${report.eod_completion}% complete` : ""}
                          {report.eod_total_tasks != null ? ` · ${report.eod_completed_tasks ?? 0}/${report.eod_total_tasks} tasks` : ""}
                        </p>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status === "reviewed" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-200" : status === "revision_requested" ? "bg-rose-500/15 text-rose-700 dark:text-rose-200" : "bg-amber-500/15 text-amber-800 dark:text-amber-200"}`}>
                        {STATUS_LABEL[status] ?? status.replaceAll("_", " ")}
                      </span>
                    </div>
                    {report.eod_summary ? <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">{report.eod_summary}</p> : null}
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {report.eod_blockers ? <div><h4 className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Blockers</h4><p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{report.eod_blockers}</p></div> : null}
                      {report.eod_tomorrow ? <div><h4 className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Next day</h4><p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{report.eod_tomorrow}</p></div> : null}
                      {report.eod_incomplete ? <div><h4 className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Not completed</h4><p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{report.eod_incomplete}</p></div> : null}
                    </div>
                    {report.eod_review_comment ? (
                      <p className="mt-4 border-t border-[var(--border)] pt-3 text-sm text-[var(--text-secondary)]">
                        Review{report.eod_reviewed_at ? ` · ${formatWhen(report.eod_reviewed_at)}` : ""}: {report.eod_review_comment}
                      </p>
                    ) : null}
                    <Link href={`/api/reports/daily/${report.id}/pdf`} className="mt-4 inline-flex text-xs font-semibold text-[var(--accent)] hover:underline">
                      Download PDF
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Work reports could not be loaded.</p>
      ) : null}
      {reports.length === 0 ? (
        role === "staff" ? null : <EmptyState title="No work reports" description="Reports visible to your account will appear here." />
      ) : (
        <div className="space-y-4">
          {reports.map((report) => (
            <article key={report.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900">{report.report_date}</h3>
                  {role === "hr_manager" ? <p className="mt-1 text-xs text-slate-500">{names.get(report.employee_id) ?? "Team member"}</p> : null}
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${report.reviewed_at ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                  {report.reviewed_at ? "Reviewed" : "Awaiting review"}
                </span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.work_summary}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {report.completed_work ? <div><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Completed</h4><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{report.completed_work}</p></div> : null}
                {report.blockers ? <div><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Blockers</h4><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{report.blockers}</p></div> : null}
                {report.next_day_plan ? <div><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Next-day plan</h4><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{report.next_day_plan}</p></div> : null}
              </div>
              {report.review_notes ? <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">HR review: {report.review_notes}</p> : null}
              {role === "hr_manager" && report.employee_id !== userId && !report.reviewed_by ? <WorkReportReviewForm id={report.id} /> : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
