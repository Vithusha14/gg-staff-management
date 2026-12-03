import { z } from "zod";

export const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "unqualified",
  "converted",
] as const;

export const FOLLOWUP_TYPES = ["call", "email", "meeting", "message", "note"] as const;

export const leadSchema = z.object({
  id: z.string().uuid(),
  student_name: z.string(),
  student_email: z.string().nullable(),
  student_phone: z.string().nullable(),
  course_interest: z.string().nullable(),
  source: z.string().nullable(),
  status: z.enum(LEAD_STATUSES),
  notes: z.string().nullable(),
  created_by: z.string().uuid(),
  assigned_to: z.string().uuid().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const leadFollowupSchema = z.object({
  id: z.string().uuid(),
  lead_id: z.string().uuid(),
  author_id: z.string().uuid(),
  interaction_type: z.enum(FOLLOWUP_TYPES),
  notes: z.string(),
  outcome: z.string().nullable(),
  next_followup_at: z.string().nullable(),
  created_at: z.string(),
});

export const staffAssigneeSchema = z.object({
  id: z.string().uuid(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  work_email: z.string().nullable(),
  employment_status: z.enum(["active", "on_leave", "inactive", "terminated"]),
});

export type Lead = z.infer<typeof leadSchema>;
export type LeadFollowup = z.infer<typeof leadFollowupSchema>;
export type StaffAssignee = z.infer<typeof staffAssigneeSchema>;

export type LeadActionState = {
  status?: "success" | "error";
  message?: string;
  fieldErrors?: Partial<Record<string, string>>;
};

export function getLeadStatusLabel(status: Lead["status"]) {
  return {
    new: "New",
    contacted: "Contacted",
    qualified: "Qualified",
    unqualified: "Unqualified",
    converted: "Converted",
  }[status];
}

export function getAssigneeName(
  assignee: Pick<StaffAssignee, "first_name" | "last_name" | "work_email"> | null,
) {
  if (!assignee) return "Unassigned";
  const name = [assignee.first_name, assignee.last_name]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ");
  return name || assignee.work_email || "Staff member";
}
