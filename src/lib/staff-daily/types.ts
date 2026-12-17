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

export type FocusArea = {
  key: string;
  label: string;
  /** Lead stages that generate one task per matching lead. Empty = one generic task. */
  stages: readonly string[];
  taskPrefix: string;
};

/** Master list used by the task builder action. Which areas a person sees depends on their position. */
export const FOCUS_AREAS: readonly FocusArea[] = [
  { key: "visa_files", label: "Visa files", stages: ["visa", "visa_processing"], taskPrefix: "Review visa file" },
  { key: "cas_followup", label: "CAS follow-up", stages: ["cas", "cas_pending"], taskPrefix: "Follow up on CAS" },
  { key: "offer_letters", label: "Offer letters", stages: ["offer", "offer_received"], taskPrefix: "Process offer letter" },
  { key: "applied_cases", label: "Applied cases", stages: ["applied"], taskPrefix: "Check application status" },
  { key: "mock_interviews", label: "Mock interviews", stages: ["interview"], taskPrefix: "Prepare mock interview" },
  { key: "commission", label: "Commission", stages: [], taskPrefix: "Follow up on commission" },
  { key: "hr_duties", label: "HR duties", stages: [], taskPrefix: "Complete HR duties" },
  // Position-specific areas
  { key: "ops_review", label: "Operations review", stages: [], taskPrefix: "Review daily operations" },
  { key: "ceo_approvals", label: "CEO approval requests", stages: [], taskPrefix: "Prepare CEO approval requests" },
  { key: "staff_oversight", label: "Staff attendance & follow-ups", stages: [], taskPrefix: "Review staff attendance and follow-ups" },
  { key: "finance_review", label: "Petty cash & payroll", stages: [], taskPrefix: "Review petty cash and payroll" },
  { key: "compliance", label: "Process compliance", stages: [], taskPrefix: "Check process compliance" },
  { key: "partner_followups", label: "Partner follow-ups", stages: [], taskPrefix: "Follow up with partners" },
  { key: "visa_checklist", label: "Visa checklist", stages: [], taskPrefix: "Update visa checklists" },
  { key: "cp_status", label: "CP status", stages: [], taskPrefix: "Update CP status" },
  { key: "counselling_sessions", label: "Counselling sessions", stages: [], taskPrefix: "Prepare counselling sessions" },
  { key: "blocked_cases", label: "Pending / blocked cases", stages: [], taskPrefix: "Resolve pending and blocked cases" },
  { key: "payment_tracking", label: "Payment tracking", stages: [], taskPrefix: "Update payment tracker" },
  { key: "sop_drafting", label: "SOP drafting", stages: [], taskPrefix: "Work on SOP drafts" },
  { key: "training_sop", label: "Training & SOPs", stages: [], taskPrefix: "Manage training and SOPs" },
  { key: "shortlisting", label: "Shortlisting", stages: [], taskPrefix: "Prepare course shortlists" },
  { key: "whatsapp_followups", label: "WhatsApp follow-ups", stages: [], taskPrefix: "Send WhatsApp follow-ups" },
  { key: "appointments", label: "Appointments", stages: [], taskPrefix: "Prepare appointments" },
  { key: "content_posts", label: "TikTok / content posts", stages: [], taskPrefix: "Produce TikTok / content posts" },
  { key: "content_calendar", label: "Content calendar", stages: [], taskPrefix: "Update content calendar" },
  { key: "partner_visits", label: "Partner visits", stages: [], taskPrefix: "Plan partner visits" },
  { key: "lead_capture", label: "Lead capture", stages: [], taskPrefix: "Capture and log new leads" },
  { key: "bd_log", label: "Daily BD log", stages: [], taskPrefix: "Complete daily BD log" },
  { key: "expense_claims", label: "Expense claims", stages: [], taskPrefix: "Submit expense claims" },
  { key: "content_production", label: "Content production", stages: [], taskPrefix: "Produce marketing content" },
  { key: "campaigns", label: "Campaigns", stages: [], taskPrefix: "Manage campaigns" },
  { key: "lead_sources", label: "Lead sources", stages: [], taskPrefix: "Review lead sources" },
  { key: "analytics_report", label: "Analytics report", stages: [], taskPrefix: "Prepare analytics report" },
  { key: "email_governance", label: "Email governance", stages: [], taskPrefix: "Review email governance" },
  { key: "meetings_prep", label: "Meetings & schedules", stages: [], taskPrefix: "Prepare meetings and schedules" },
  { key: "document_registry", label: "Document registry", stages: [], taskPrefix: "Update document registry" },
  { key: "exec_coordination", label: "Executive coordination", stages: [], taskPrefix: "Coordinate executive tasks" },
  { key: "visitor_log", label: "Visitor log", stages: [], taskPrefix: "Maintain visitor log" },
  { key: "walkin_leads", label: "Walk-in leads", stages: [], taskPrefix: "Log walk-in leads" },
  { key: "petty_cash", label: "Petty cash", stages: [], taskPrefix: "Update petty cash" },
  { key: "bug_fixes", label: "Bug fixes", stages: [], taskPrefix: "Fix reported bugs" },
  { key: "feature_dev", label: "Feature development", stages: [], taskPrefix: "Work on feature development" },
  { key: "code_review", label: "Code review / PRs", stages: [], taskPrefix: "Review pull requests" },
  { key: "deployments", label: "Deployments & releases", stages: [], taskPrefix: "Handle deployments and releases" },
  { key: "documentation", label: "Documentation", stages: [], taskPrefix: "Update documentation" },
  { key: "system_health", label: "System health check", stages: [], taskPrefix: "Run system health check" },
];
export type FocusAreaKey = string;

const GENERIC_AREAS = [
  "visa_files", "cas_followup", "offer_letters", "applied_cases", "mock_interviews", "commission", "hr_duties",
];

/** Focus areas shown on the "Build my to-do list" card, by position code. Always optional. */
const FOCUS_AREAS_BY_POSITION: Record<string, string[]> = {
  coo: ["ops_review", "ceo_approvals", "staff_oversight", "finance_review", "compliance", "commission"],
  head_bd_visa: ["visa_files", "partner_followups", "visa_checklist", "cp_status", "counselling_sessions", "commission", "expense_claims"],
  head_admissions_hr: ["applied_cases", "offer_letters", "blocked_cases", "payment_tracking", "training_sop", "hr_duties", "staff_oversight"],
  admissions_executive: ["applied_cases", "offer_letters", "cas_followup", "blocked_cases", "payment_tracking", "sop_drafting", "mock_interviews"],
  student_counsellor: ["counselling_sessions", "shortlisting", "whatsapp_followups", "appointments", "mock_interviews", "applied_cases", "sop_drafting"],
  jr_counsellor_tiktok: ["whatsapp_followups", "appointments", "mock_interviews", "content_posts", "content_calendar"],
  bd_executive: ["lead_capture", "partner_visits", "partner_followups", "bd_log", "expense_claims"],
  marketing_social_lead: ["content_production", "content_calendar", "campaigns", "lead_sources", "analytics_report"],
  comms_coordinator: ["email_governance", "meetings_prep", "document_registry", "exec_coordination"],
  front_desk: ["visitor_log", "appointments", "walkin_leads", "petty_cash"],
  software_engineer: ["bug_fixes", "feature_dev", "code_review", "deployments", "documentation", "system_health"],
};

/** Positions that work on assigned leads, so the optional "Students" picker is relevant. */
const LEAD_POSITIONS = new Set([
  "head_bd_visa", "head_admissions_hr", "admissions_executive", "student_counsellor",
  "jr_counsellor_tiktok", "bd_executive", "front_desk",
]);

export function getFocusAreasFor(positionCode: string | null | undefined): FocusArea[] {
  const keys = (positionCode && FOCUS_AREAS_BY_POSITION[positionCode]) || GENERIC_AREAS;
  return keys
    .map((key) => FOCUS_AREAS.find((a) => a.key === key))
    .filter((a): a is FocusArea => Boolean(a));
}

export function positionUsesLeads(positionCode: string | null | undefined): boolean {
  return !positionCode || !(positionCode in FOCUS_AREAS_BY_POSITION) || LEAD_POSITIONS.has(positionCode);
}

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
