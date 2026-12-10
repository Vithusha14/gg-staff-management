import type { Metadata } from "next";
import Link from "next/link";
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
import { EndOfDayReportForm } from "./report-form";

export const metadata: Metadata = {
  title: "End of Day Report | Global Guidance",
};

export const instant = false;

export default async function EndOfDayReportPage() {
  const profile = await requireRole("staff");
  const supabase = await createClient();
  const workDate = new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE });

  const [attendanceRes, detailsRes, tasksRes, followupsToday, whatsappContacts] = await Promise.all([
    supabase
      .from("attendance")
      .select("id, check_in_at, check_out_at")
      .eq("employee_id", profile.id)
      .eq("work_date", workDate)
      .maybeSingle(),
    supabase.from("staff_daily_attendance").select("*").eq("user_id", profile.id).eq("work_date", workDate).maybeSingle(),
    supabase.from("tasks").select("*").eq("assigned_to", profile.id).limit(400),
    supabase
      .from("lead_followups")
      .select("id, lead_id, interaction_type, notes, created_at, next_followup_at")
      .eq("created_by", profile.id)
      .gte("created_at", `${workDate}T00:00:00+05:30`)
      .lte("created_at", `${workDate}T23:59:59.999+05:30`)
      .limit(50),
    getReportWhatsAppContacts(),
  ]);

  if (!attendanceRes.data) {
    return (
      <div className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50 p-6 dark:border-amber-500/30 dark:bg-amber-500/10">
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Check in required</h1>
        <p className="text-sm text-slate-700 dark:text-slate-200">
          You need an active check-in before filing today&apos;s end-of-day report.
        </p>
        <Link
          href="/staff/dashboard"
          className="inline-flex rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700"
        >
          Go to Dashboard
        </Link>
      </div>
    );
  }

  const details = detailsRes.data as Record<string, unknown> | null;
  const allTasks = (tasksRes.data ?? []) as Record<string, unknown>[];
  const reportTasks = allTasks.filter((task) => {
    const dueAt = task.due_at ?? task.due_date;
    const work = task.work_date ? String(task.work_date).slice(0, 10) : null;
    const taskDate =
      work ?? new Date(String(dueAt ?? task.created_at)).toLocaleDateString("en-CA", { timeZone: TIMEZONE });
    const completed = isDoneStatus(String(task.status ?? "todo"));
    return completed ? taskDate === workDate : !dueAt || taskDate <= workDate;
  });

  const completed = reportTasks.filter((t) => isDoneStatus(String(t.status ?? "")));
  const blocked = reportTasks.filter((t) => String(t.status) === "blocked");
  const inProgress = reportTasks.filter((t) => String(t.status) === "in_progress");
  const pending = reportTasks.filter((t) => isPendingStatus(String(t.status ?? "todo")));
  const completion = reportTasks.length ? Math.round((completed.length / reportTasks.length) * 100) : 0;
  const leadSummary = await loadLeadActivitySummary(profile.id, workDate);

  const location =
    WORK_MODES.find((m) => m.value === details?.work_mode)?.label ?? String(details?.work_mode ?? "—");
  const mood = moodLabelFromScore(typeof details?.mood === "number" ? details.mood : null);

  const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-GB", {
      timeZone: TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

  const alreadySubmitted = ["submitted", "under_review", "reviewed"].includes(String(details?.eod_status ?? ""));
  const followupNotes = ((followupsToday.data ?? []) as Record<string, unknown>[])
    .slice(0, 8)
    .map((f) => String(f.notes ?? f.interaction_type ?? "Follow-up logged"));

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">End of Day Report</h1>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Review totals, edit notes, preview as a document, then submit. Does not check you out.
        </p>
      </div>

      <EndOfDayReportForm
        staffName={profile.fullName}
        staffId={profile.id}
        workDate={workDate}
        checkInAt={clock(String(attendanceRes.data.check_in_at))}
        location={location}
        mood={mood}
        alreadySubmitted={alreadySubmitted}
        reportId={details?.id ? String(details.id) : null}
        pdfPath={details?.pdf_path ? String(details.pdf_path) : null}
        eodStatus={String(details?.eod_status ?? "draft")}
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
          summary: String(details?.eod_summary ?? "") || completed.map((t) => `- ${String(t.title ?? "")}`).join("\n"),
          incomplete:
            String(details?.eod_incomplete ?? "") ||
            [...pending, ...inProgress, ...blocked].map((t) => `- ${String(t.title ?? "")}`).join("\n"),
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
    </div>
  );
}
