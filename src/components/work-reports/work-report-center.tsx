import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { WorkReportForm, WorkReportReviewForm } from "@/components/work-reports/work-report-forms";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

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

export async function WorkReportCenter({
  role,
  userId,
}: {
  role: Extract<AppRole, "hr_manager" | "staff">;
  userId: string;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daily_work_reports")
    .select("id, employee_id, report_date, work_summary, completed_work, blockers, next_day_plan, reviewed_by, reviewed_at, review_notes")
    .order("report_date", { ascending: false })
    .limit(100);
  const reports = (data ?? []) as WorkReport[];
  let names = new Map<string, string>();
  let loadError = Boolean(error);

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
        description={role === "staff" ? "Submit one report per Colombo calendar day." : "Review reports submitted by Staff; content is immutable after submission."}
      />
      {role === "staff" ? <WorkReportForm /> : null}
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Work reports could not be loaded.</p>
      ) : reports.length === 0 ? (
        <EmptyState title="No work reports" description="Reports visible to your account will appear here." />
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
