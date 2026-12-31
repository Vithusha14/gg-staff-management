import "server-only";

import { isMissingClearedAt } from "@/lib/notifications/query";
import { createClient } from "@/lib/supabase/server";
import { PIPELINE_STAGES } from "@/lib/leads/pipeline-stages";

export type StudentLead = {
  id: string;
  student_name: string;
  student_email: string | null;
  student_phone: string | null;
  course_interest: string | null;
  status: string;
  pipeline_stage: string | null;
  notes: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
};

export type StudentCounsellor = {
  id: string;
  fullName: string;
  email: string | null;
  jobTitle: string | null;
};

export type StudentAdmission = {
  id: string;
  application_number: string;
  program: string;
  status: string;
  student_name: string;
  created_at: string;
  updated_at: string;
  managed_by: string | null;
};

export function pipelineLabel(stage: string | null | undefined) {
  if (!stage) return "New Enquiry";
  return PIPELINE_STAGES.find((s) => s.value === stage)?.label ?? stage;
}

export async function getLinkedStudentLead(
  userId: string,
): Promise<StudentLead | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select(
      "id, student_name, student_email, student_phone, course_interest, status, pipeline_stage, notes, assigned_to, created_at, updated_at",
    )
    .eq("student_user_id", userId)
    .maybeSingle();

  if (error || !data) return null;
  return {
    id: String(data.id),
    student_name: String(data.student_name ?? "Student"),
    student_email: data.student_email == null ? null : String(data.student_email),
    student_phone: data.student_phone == null ? null : String(data.student_phone),
    course_interest:
      data.course_interest == null ? null : String(data.course_interest),
    status: String(data.status ?? "new"),
    pipeline_stage:
      data.pipeline_stage == null ? null : String(data.pipeline_stage),
    notes: data.notes == null ? null : String(data.notes),
    assigned_to: data.assigned_to == null ? null : String(data.assigned_to),
    created_at: String(data.created_at),
    updated_at: String(data.updated_at),
  };
}

export async function getCounsellor(
  assignedTo: string | null,
): Promise<StudentCounsellor | null> {
  if (!assignedTo) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, work_email, job_title")
    .eq("id", assignedTo)
    .maybeSingle();
  if (!data) return null;
  const fullName =
    [data.first_name, data.last_name].filter(Boolean).join(" ").trim() ||
    "Counsellor";
  return {
    id: String(data.id),
    fullName,
    email: data.work_email == null ? null : String(data.work_email),
    jobTitle: data.job_title == null ? null : String(data.job_title),
  };
}

export async function getStudentAdmissions(
  leadId: string,
): Promise<StudentAdmission[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("admissions")
    .select(
      "id, application_number, program, status, student_name, created_at, updated_at, managed_by",
    )
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false });

  return (data ?? []).map((row) => ({
    id: String(row.id),
    application_number: String(row.application_number),
    program: String(row.program),
    status: String(row.status),
    student_name: String(row.student_name),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    managed_by: row.managed_by == null ? null : String(row.managed_by),
  }));
}

export async function getRecentNotifications(userId: string, limit = 5) {
  const supabase = await createClient();
  const load = (hideCleared: boolean) => {
    let query = supabase
      .from("notifications")
      .select("id, title, body, created_at, read_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (hideCleared) query = query.is("cleared_at", null);
    return query;
  };
  const filtered = await load(true);
  if (!filtered.error) return filtered.data ?? [];
  if (!isMissingClearedAt(filtered.error)) return [];
  const fallback = await load(false);
  return fallback.data ?? [];
}
