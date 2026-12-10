export const TIMEZONE = "Asia/Colombo";
export const LATE_AFTER = "09:15";

export const WORK_MODES = [
  { value: "office", label: "Office" },
  { value: "remote", label: "Work From Home" },
  { value: "other", label: "Other" },
] as const;
export type WorkMode = (typeof WORK_MODES)[number]["value"];

export const MOOD_OPTIONS = [
  { value: "happy", label: "Happy", score: 5 },
  { value: "focused", label: "Focused", score: 4 },
  { value: "normal", label: "Normal", score: 3 },
  { value: "tired", label: "Tired", score: 2 },
  { value: "stressed", label: "Stressed", score: 1 },
] as const;
export type MoodLabel = (typeof MOOD_OPTIONS)[number]["value"];

export const TASK_STATUSES = [
  { value: "todo", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "blocked", label: "Blocked" },
  { value: "completed", label: "Completed" },
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number]["value"];

export const TASK_PRIORITIES = [
  { value: "urgent", label: "Critical", rank: 1 },
  { value: "high", label: "High", rank: 2 },
  { value: "normal", label: "Medium", rank: 3 },
  { value: "low", label: "Low", rank: 4 },
] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number]["value"];

export const FOCUS_AREAS = [
  { key: "visa_files", label: "Visa files", stages: ["visa", "visa_processing"], taskPrefix: "Review visa file" },
  { key: "cas_followup", label: "CAS follow-up", stages: ["cas", "cas_pending"], taskPrefix: "Follow up on CAS" },
  { key: "offer_letters", label: "Offer letters", stages: ["offer", "offer_received"], taskPrefix: "Process offer letter" },
  { key: "applied_cases", label: "Applied cases", stages: ["applied"], taskPrefix: "Check application status" },
  { key: "mock_interviews", label: "Mock interviews", stages: ["interview"], taskPrefix: "Prepare mock interview" },
  { key: "commission", label: "Commission", stages: [], taskPrefix: "Follow up on commission" },
  { key: "hr_duties", label: "HR duties", stages: [], taskPrefix: "Complete HR duties" },
] as const;
export type FocusAreaKey = (typeof FOCUS_AREAS)[number]["key"];

export const DECLARATIONS = [
  { value: "all_done", label: "Yes, all done" },
  { value: "partial", label: "Yes, partial" },
  { value: "not_filed", label: "No, not filed" },
] as const;

export type StudentOption = { id: string; name: string; stage: string | null };

export type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  category: string | null;
  progress: number;
  progressNotes: string | null;
  due: string | null;
  workDate: string | null;
  createdAt: string | null;
  completedAt: string | null;
  sortOrder: number;
};

export type AttendanceRow = {
  id: string | null;
  has_details: boolean;
  check_in_at: string;
  work_mode: string;
  mood: number | null;
  mood_label: string | null;
  focus: string | null;
  is_late: boolean;
  check_out_at: string | null;
  eod_summary: string | null;
  eod_blockers: string | null;
  eod_tomorrow: string | null;
  eod_incomplete: string | null;
  eod_incomplete_reason: string | null;
  eod_achievements: string | null;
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
  report_data: Record<string, unknown> | null;
  pdf_path: string | null;
};

export type ActionResult = { ok: true; message: string; reportId?: string } | { ok: false; message: string };

export const isDoneStatus = (s: string) =>
  ["done", "completed", "complete", "closed"].includes(s.toLowerCase());

export const isPendingStatus = (s: string) =>
  ["todo", "pending", "open", "new"].includes(s.toLowerCase());

export function leadName(l: Record<string, unknown>): string {
  const joined = [l.first_name, l.last_name].filter(Boolean).join(" ").trim();
  return String(
    l.full_name ?? (joined || null) ?? l.name ?? l.student_name ?? l.lead_name ?? "Unnamed",
  );
}

export function leadStage(l: Record<string, unknown>): string | null {
  const v = l.stage ?? l.status ?? l.pipeline_stage;
  return v ? String(v) : null;
}

export function moodScore(label: string | null | undefined): number {
  return MOOD_OPTIONS.find((m) => m.value === label)?.score ?? 3;
}

export function moodLabelFromScore(score: number | null | undefined): string {
  if (!score) return "Normal";
  return MOOD_OPTIONS.find((m) => m.score === score)?.label ?? "Normal";
}

export function priorityRank(priority: unknown): 1 | 2 | 3 | 4 {
  const p = String(priority ?? "").toLowerCase();
  if (["urgent", "critical", "p1"].includes(p)) return 1;
  if (["high", "p2"].includes(p)) return 2;
  if (["low", "p4"].includes(p)) return 4;
  return 3;
}
