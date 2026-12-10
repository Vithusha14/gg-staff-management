import { NextResponse } from "next/server";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { buildDailyReportPdf } from "@/lib/staff-daily/pdf";
import { TIMEZONE, WORK_MODES, moodLabelFromScore } from "@/lib/staff-daily/types";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const profile = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid report id" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: report, error } = await supabase
    .from("staff_daily_attendance")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !report) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  if (profile.role === "staff" && String(report.user_id) !== profile.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const pdfPath = report.pdf_path ? String(report.pdf_path) : null;
  if (pdfPath) {
    const downloaded = await supabase.storage.from("daily-work-report-pdfs").download(pdfPath);
    if (!downloaded.error && downloaded.data) {
      const bytes = await downloaded.data.arrayBuffer();
      return new NextResponse(bytes, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="daily-report-${report.work_date}.pdf"`,
        },
      });
    }
  }

  // On-demand generation from snapshot / columns when storage file is missing.
  const { data: staffProfile } = await supabase
    .from("profiles")
    .select("first_name, last_name")
    .eq("id", report.user_id)
    .maybeSingle();

  const snapshot = (report.report_data ?? {}) as Record<string, unknown>;
  const taskSummary = (snapshot.task_summary ?? {}) as Record<string, number>;
  const leadSummary = (snapshot.lead_summary ?? {}) as Record<string, number>;
  const attendanceSnap = (snapshot.attendance ?? {}) as Record<string, string>;

  const staffName = [staffProfile?.first_name, staffProfile?.last_name].filter(Boolean).join(" ") || "Staff member";
  const location =
    attendanceSnap.location ||
    WORK_MODES.find((m) => m.value === report.work_mode)?.label ||
    String(report.work_mode ?? "—");
  const mood =
    attendanceSnap.mood ||
    String(report.mood_label ?? "") ||
    moodLabelFromScore(typeof report.mood === "number" ? report.mood : null);

  const pdfBytes = await buildDailyReportPdf({
    staffName,
    staffId: String(report.user_id),
    workDate: String(report.work_date),
    checkInAt: report.check_in_at
      ? new Date(String(report.check_in_at)).toLocaleTimeString("en-GB", {
          timeZone: TIMEZONE,
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : null,
    checkOutAt: report.check_out_at
      ? new Date(String(report.check_out_at)).toLocaleTimeString("en-GB", {
          timeZone: TIMEZONE,
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : null,
    location,
    mood,
    taskSummary: {
      total: Number(taskSummary.total ?? report.eod_total_tasks ?? 0),
      completed: Number(taskSummary.completed ?? report.eod_completed_tasks ?? 0),
      pending: Number(taskSummary.pending ?? report.eod_pending_tasks ?? 0),
      inProgress: Number(taskSummary.in_progress ?? report.eod_in_progress_tasks ?? 0),
      blocked: Number(taskSummary.blocked ?? 0),
      completionPercentage: Number(taskSummary.completion_percentage ?? report.eod_completion ?? 0),
    },
    completedTasks: Array.isArray(snapshot.completed_tasks)
      ? (snapshot.completed_tasks as string[])
      : String(report.eod_summary ?? "")
          .split("\n")
          .map((s) => s.replace(/^- /, "").trim())
          .filter(Boolean),
    pendingTasks: Array.isArray(snapshot.pending_tasks)
      ? (snapshot.pending_tasks as string[])
      : String(report.eod_incomplete ?? "")
          .split("\n")
          .map((s) => s.replace(/^- /, "").trim())
          .filter(Boolean),
    leadSummary: {
      totalHandled: Number(leadSummary.total_handled ?? 0),
      contacted: Number(leadSummary.contacted ?? report.eod_leads_contacted ?? 0),
      completed: Number(leadSummary.completed ?? 0),
      pending: Number(leadSummary.pending ?? 0),
      followupsCompleted: Number(leadSummary.followups_completed ?? 0),
      followupsRemaining: Number(leadSummary.followups_remaining ?? 0),
    },
    achievements: String(snapshot.achievements ?? report.eod_achievements ?? "—"),
    challenges: String(snapshot.challenges ?? report.eod_blockers ?? "—"),
    additionalNotes: String(snapshot.additional_notes ?? report.eod_incomplete_reason ?? "—"),
    nextDayPlan: String(snapshot.next_day_plan ?? report.eod_tomorrow ?? "—"),
    submittedAt: report.eod_submitted_at
      ? new Date(String(report.eod_submitted_at)).toLocaleString("en-GB", { timeZone: TIMEZONE })
      : "—",
  });

  return new NextResponse(Buffer.from(pdfBytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="daily-report-${report.work_date}.pdf"`,
    },
  });
}
