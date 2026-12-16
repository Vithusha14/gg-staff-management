/** Client-safe application status model shared by Admin, Admissions and Counsellor portals. */

export const APPLICATION_STATUSES = [
  "draft",
  "application_sent",
  "pending_docs",
  "conditional_offer",
  "unconditional_offer",
  "deposit_paid",
  "cas_issued",
  "visa_applied",
  "visa_granted",
  "visa_refused",
  "enrolled",
  "rejected",
  "not_meeting_entry",
  "not_eligible_ielts_waiver",
  "programme_closed",
  "withdrawn",
  "deferred",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Files that need action before they can progress. */
export const BLOCKED_STATUSES: ApplicationStatus[] = [
  "pending_docs",
  "not_meeting_entry",
  "not_eligible_ielts_waiver",
  "programme_closed",
  "deferred",
];

/** Offer-stage and post-offer progression. */
export const OFFER_STATUSES: ApplicationStatus[] = [
  "conditional_offer",
  "unconditional_offer",
  "deposit_paid",
  "cas_issued",
  "visa_applied",
  "visa_granted",
  "enrolled",
];

export const SUBMITTED_STATUSES: ApplicationStatus[] = ["application_sent"];

export const PAYMENT_TYPES = [
  "application_fee",
  "tuition_deposit",
  "tuition_balance",
  "visa_fee",
  "accommodation",
  "service_fee",
  "other",
] as const;

export const PAYMENT_STATUSES = ["pending", "received", "overdue", "refunded"] as const;

export const SOP_STATUSES = ["draft", "in_review", "approved", "sent"] as const;

export const SOP_SECTIONS = [
  { key: "introduction", label: "Introduction", hint: "Who you are, where you are from, and your goal." },
  { key: "academic_background", label: "Academic background", hint: "Qualifications, grades, relevant modules or projects." },
  { key: "work_experience", label: "Work / extracurricular experience", hint: "Internships, jobs, volunteering and achievements." },
  { key: "why_course", label: "Why this course", hint: "Interest in the subject and how it fits your path." },
  { key: "why_university", label: "Why this university", hint: "Specific modules, faculty, facilities or reputation." },
  { key: "why_destination", label: "Why this country", hint: "Reasons for studying abroad in the chosen destination." },
  { key: "career_goals", label: "Career goals", hint: "Short- and long-term plans after graduation." },
  { key: "conclusion", label: "Conclusion", hint: "Closing statement and commitment." },
] as const;

export type SopSectionKey = (typeof SOP_SECTIONS)[number]["key"];

export const INTERVIEW_CHECKLIST = [
  { key: "confirm_schedule", label: "Confirm interview date, time and platform" },
  { key: "review_background", label: "Review student academic background and course choice" },
  { key: "common_questions", label: "Prepare common university interview questions" },
  { key: "documents_ready", label: "Check document readiness (passport, transcripts, English test)" },
  { key: "practice_intro", label: "Practice introduction and motivation answers" },
  { key: "tech_check", label: "Confirm camera / audio / quiet space for online interviews" },
  { key: "log_outcome", label: "Log outcome and next steps in Lead Centre after the interview" },
] as const;

export const INTERVIEW_OUTCOMES = ["pending", "passed", "failed", "rescheduled", "not_required"] as const;

export function humanizeStatus(value: string | null | undefined) {
  return String(value ?? "").replace(/_/g, " ");
}
