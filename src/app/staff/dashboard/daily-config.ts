// src/app/staff/dashboard/daily-config.ts
// Shared constants + types. Edit FOCUS_AREAS `stages` to match the values
// stored in your `leads.stage` column.

export const TIMEZONE = "Asia/Colombo";
export const LATE_AFTER = "09:15"; // HH:MM, 24h

export const WORK_MODES = [
  { value: "office", label: "Office" },
  { value: "remote", label: "Remote" },
  { value: "field", label: "Field" },
  { value: "half_day", label: "Half day" },
  { value: "sick", label: "Sick leave" },
] as const;
export type WorkMode = (typeof WORK_MODES)[number]["value"];

export const TASK_STATUSES = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number]["value"];

export const FOCUS_AREAS = [
  { key: "visa_files", label: "Visa files", stages: ["visa", "visa_processing"], taskPrefix: "Review visa file" },
  { key: "cas_followup", label: "CAS follow-up", stages: ["cas", "cas_pending"], taskPrefix: "Follow up on CAS" },
  { key: "offer_letters", label: "Offer letters", stages: ["offer", "offer_received"], taskPrefix: "Process offer letter" },
  { key: "applied_cases", label: "Applied cases", stages: ["applied"], taskPrefix: "Check application status" },
  { key: "mock_interviews", label: "Mock interviews", stages: ["interview"], taskPrefix: "Prepare mock interview" },
  { key: "admin_duties", label: "Admin duties", stages: [], taskPrefix: "Complete admin duties" },
] as const;
export type FocusAreaKey = (typeof FOCUS_AREAS)[number]["key"];

export type StudentOption = { id: string; name: string; stage: string | null };

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  progress: number;
  due: string | null;
};

export type AttendanceRow = {
  id: string | null;
  has_details: boolean; // true once the morning plan has been saved
  check_in_at: string;
  work_mode: string;
  mood: number | null;
  focus: string | null;
  is_late: boolean;
  check_out_at: string | null;
  eod_summary: string | null;
  eod_blockers: string | null;
  eod_tomorrow: string | null;
  eod_incomplete: string | null;
  eod_incomplete_reason: string | null;
  eod_completion: number | null;
  eod_leads_contacted: number | null;
  eod_registrations: number | null;
  eod_offers: number | null;
  eod_declaration: string | null;
  eod_status: string;
  eod_submitted_at: string | null;
  eod_review_comment: string | null;
  eod_total_tasks: number;
  eod_completed_tasks: number;
  eod_in_progress_tasks: number;
  eod_pending_tasks: number;
  eod_overdue_tasks: number;
};

export const DECLARATIONS = [
  { value: "all_done", label: "Yes, all done" },
  { value: "partial", label: "Yes, partial" },
  { value: "not_filed", label: "No, not filed" },
] as const;

// Your tasks table may use any of these as the "finished" status.
export const isDoneStatus = (s: string) => ["done", "completed", "complete", "closed"].includes(s);

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

// Defensive readers: your `leads` table may name these columns differently.
export function leadName(l: Record<string, unknown>): string {
  const joined = [l.first_name, l.last_name].filter(Boolean).join(" ").trim();
  return String(l.full_name ?? (joined || null) ?? l.name ?? l.student_name ?? l.lead_name ?? "Unnamed");
}
export function leadStage(l: Record<string, unknown>): string | null {
  const v = l.stage ?? l.status ?? l.pipeline_stage;
  return v ? String(v) : null;
}
