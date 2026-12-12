import type { Metadata } from "next";
import Link from "next/link";
import { CheckInControl, CheckOutControl } from "@/components/attendance/attendance-controls";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import {
  TIMEZONE,
  WORK_MODES,
  isDoneStatus,
  isPendingStatus,
  moodLabelFromScore,
} from "@/app/staff/dashboard/daily-config";
import { loadLeadActivitySummary } from "@/app/staff/dashboard/daily-actions";
import { getReportWhatsAppContacts } from "@/lib/staff-daily/whatsapp";
import { EndOfDayReportForm } from "@/app/staff/end-of-day-report/report-form";

export const metadata: Metadata = { title: "End of Day | HR" };

export const instant = false;

export default async function HrEndOfDayPage() {
  const profile = await requireRole("hr_manager");
  const supabase = await createClient();
  const workDate = new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE });

  const [attendanceRes, detailsRes, tasksRes, followupsToday, whatsappContacts, pendingReports] =
    await Promise.all([
      supabase
        .from("attendance")
        .select("id, check_in_at, check_out_at")
        .eq("employee_id", profile.id)
        .eq("work_date", workDate)
        .maybeSingle(),
      supabase
        .from("staff_daily_attendance")
        .select("*")
        .eq("user_id", profile.id)
        .eq("work_date", workDate)
        .maybeSingle(),
      supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(400),
      supabase
        .from("lead_followups")
        .select("id, lead_id, interaction_type, notes, created_at, next_followup_at")
        .eq("author_id", profile.id)
        .gte("created_at", `${workDate}T00:00:00+05:30`)
        .lte("created_at", `${workDate}T23:59:59.999+05:30`)
        .limit(50),
      getReportWhatsAppContacts({ reviewersOnly: "admin" }),
      supabase
        .from("staff_daily_attendance")
        .select("id", { count: "exact", head: true })
        .eq("work_date", workDate)
        .not("eod_submitted_at", "is", null),
    ]);

  const attendance = attendanceRes.data;
  const details = detailsRes.data as Record<string, unknown> | null;
  const allTasks = (tasksRes.data ?? []) as Record<string, unknown>[];
  const reportTasks = allTasks.filter((task) => {
    const dueAt = task.due_at ?? task.due_date;
    const work = task.work_date ? String(task.work_date).slice(0, 10) : null;
    const taskDate =
      work ??
      new Date(String(dueAt ?? task.created_at)).toLocaleDateString("en-CA", {
        timeZone: TIMEZONE,
      });
    const completed = isDoneStatus(String(task.status ?? "todo"));
    return completed ? taskDate === workDate : !dueAt || taskDate <= workDate;
  });

  const completed = reportTasks.filter((t) => isDoneStatus(String(t.status ?? "")));
  const blocked = reportTasks.filter((t) => String(t.status) === "blocked");
  const inProgress = reportTasks.filter((t) => String(t.status) === "in_progress");
  const pending = reportTasks.filter((t) => isPendingStatus(String(t.status ?? "todo")));
  const completion = reportTasks.length
    ? Math.round((completed.length / reportTasks.length) * 100)
    : 0;
  const leadSummary = await loadLeadActivitySummary(profile.id, workDate);

  const location =
    WORK_MODES.find((m) => m.value === details?.work_mode)?.label ??
    String(details?.work_mode ?? "-");
  const mood = moodLabelFromScore(typeof details?.mood === "number" ? details.mood : null);
  const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-GB", {
      timeZone: TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  const alreadySubmitted = ["submitted", "under_review", "reviewed"].includes(
    String(details?.eod_status ?? ""),
  );
  const followupNotes = ((followupsToday.data ?? []) as Record<string, unknown>[])
    .slice(0, 8)
    .map((f) => String(f.notes ?? f.interaction_type ?? "Follow-up logged"));

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Daily close"
        title="End of day"
        description="Check in/out like Staff, submit your own work report to Admin, and continue reviewing staff reports."
      />

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <h2 className="text-base font-bold text-[var(--text-primary)]">My attendance</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {attendance?.check_in_at
            ? `Checked in at ${clock(String(attendance.check_in_at))}`
            : "Not checked in yet - same check-in process as Staff."}
        </p>
        <div className="mt-4">
          {!attendance ? (
            <CheckInControl />
          ) : attendance.check_out_at ? (
            <p className="text-sm font-semibold text-emerald-700">
              Checked out at {clock(String(attendance.check_out_at))}
            </p>
          ) : (
            <CheckOutControl id={attendance.id} />
          )}
        </div>
      </section>

      {!attendance ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-100 p-5 text-sm font-medium text-amber-950">
          Check in first, then prepare and submit your daily work report to Admin.
          <div className="mt-3">
            <Link
              href="/hr/dashboard"
              className="inline-flex rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-600"
            >
              Go to HR Dashboard
            </Link>
          </div>
        </div>
      ) : (
        <section className="space-y-3">
          <div className="rounded-xl border border-sky-300/40 bg-sky-500/10 px-4 py-3 text-sm text-[var(--text-primary)]">
            Your report is submitted to <strong>Admin</strong> for review (not to other HR). Staff
            reports you review stay under Daily Work Reports.
          </div>
          <EndOfDayReportForm
            staffName={profile.fullName}
            staffId={profile.id}
            workDate={workDate}
            checkInAt={clock(String(attendance.check_in_at))}
            location={location}
            mood={mood}
            alreadySubmitted={alreadySubmitted}
            reportId={details?.id ? String(details.id) : null}
            pdfPath={details?.pdf_path ? String(details.pdf_path) : null}
            eodStatus={String(details?.eod_status ?? "draft")}
            dashboardHref="/hr/dashboard"
            stats={{
              total: reportTasks.length,
              completed: completed.length,
              pending: pending.length,
              inProgress: inProgress.length,
              blocked: blocked.length,
              completion,
            }}
            completedTitles={completed.map((t) => String(t.title ?? ""))}
            openTitles={[...pending, ...inProgress, ...blocked].map((t) => String(t.title ?? ""))}
            leadSummary={leadSummary}
            followupNotes={followupNotes}
            whatsappContacts={whatsappContacts}
            initial={{
              summary:
                String(details?.eod_summary ?? "") ||
                completed.map((t) => `- ${String(t.title ?? "")}`).join("\n"),
              incomplete:
                String(details?.eod_incomplete ?? "") ||
                [...pending, ...inProgress, ...blocked]
                  .map((t) => `- ${String(t.title ?? "")}`)
                  .join("\n"),
              incompleteReason: String(details?.eod_incomplete_reason ?? ""),
              achievements: String(details?.eod_achievements ?? ""),
              escalations: String(details?.eod_blockers ?? ""),
              tomorrow: String(details?.eod_tomorrow ?? ""),
              declaration: String(details?.eod_declaration ?? ""),
              leadsContacted: Number(details?.eod_leads_contacted ?? leadSummary.contacted) || 0,
              registrations: Number(details?.eod_registrations ?? 0) || 0,
              offers: Number(details?.eod_offers ?? 0) || 0,
              completion: Number(details?.eod_completion ?? completion) || completion,
            }}
          />
        </section>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <h2 className="text-base font-bold text-[var(--text-primary)]">Staff EOD reports today</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {pendingReports.count ?? 0} report{(pendingReports.count ?? 0) === 1 ? "" : "s"} submitted
          today - keep reviewing staff reports as before.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/hr/daily-work-reports"
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-600"
          >
            Review daily work reports
          </Link>
          <Link
            href="/hr/my-tasks"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)]"
          >
            My Tasks
          </Link>
        </div>
      </section>
    </div>
  );
}
