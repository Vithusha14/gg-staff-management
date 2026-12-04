"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type WorkReportActionState = {
  status?: "success" | "error";
  message?: string;
};

const reportId = z.string().uuid();

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function refreshReports() {
  revalidatePath("/staff/work-reports");
  revalidatePath("/hr/daily-work-reports");
}

export async function submitWorkReportAction(
  _previousState: WorkReportActionState,
  formData: FormData,
): Promise<WorkReportActionState> {
  const profile = await requireRole("staff");
  const parsed = z
    .object({
      work_summary: z.string().trim().min(1, "Enter a work summary.").max(5000),
      completed_work: z.string().trim().max(5000),
      blockers: z.string().trim().max(3000),
      next_day_plan: z.string().trim().max(3000),
    })
    .safeParse({
      work_summary: field(formData, "work_summary"),
      completed_work: field(formData, "completed_work"),
      blockers: field(formData, "blockers"),
      next_day_plan: field(formData, "next_day_plan"),
    });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Review the report details.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("daily_work_reports").insert({
    employee_id: profile.id,
    work_summary: parsed.data.work_summary,
    completed_work: parsed.data.completed_work || null,
    blockers: parsed.data.blockers || null,
    next_day_plan: parsed.data.next_day_plan || null,
  });

  if (error) {
    console.error("Daily work report submission failed.", error.code ?? "unknown");
    return {
      status: "error",
      message:
        error.code === "23505"
          ? "A report has already been submitted for today."
          : "The report could not be submitted.",
    };
  }

  refreshReports();
  return { status: "success", message: "Daily work report submitted." };
}

export async function reviewWorkReportAction(
  _previousState: WorkReportActionState,
  formData: FormData,
): Promise<WorkReportActionState> {
  const profile = await requireRole("hr_manager");
  const parsed = z
    .object({
      id: reportId,
      notes: z.string().trim().max(2000),
    })
    .safeParse({
      id: field(formData, "id"),
      notes: field(formData, "notes"),
    });

  if (!parsed.success) {
    return { status: "error", message: "Invalid report review." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daily_work_reports")
    .update({
      reviewed_by: profile.id,
      reviewed_at: new Date().toISOString(),
      review_notes: parsed.data.notes || null,
    })
    .eq("id", parsed.data.id)
    .is("reviewed_by", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Daily work report review failed.", error?.code ?? "not_updated");
    return {
      status: "error",
      message: "This report could not be reviewed. It may already be reviewed or belong to your account.",
    };
  }

  refreshReports();
  return { status: "success", message: "Report reviewed." };
}
