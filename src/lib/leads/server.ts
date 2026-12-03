import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  leadFollowupSchema,
  leadSchema,
  staffAssigneeSchema,
  type Lead,
  type LeadFollowup,
  type StaffAssignee,
} from "./types";

const LEAD_SELECT =
  "id, student_name, student_email, student_phone, course_interest, source, status, notes, created_by, assigned_to, created_at, updated_at";
const FOLLOWUP_SELECT =
  "id, lead_id, author_id, interaction_type, notes, outcome, next_followup_at, created_at";

export type LeadListResult =
  | { ok: true; leads: Lead[]; count: number }
  | { ok: false };

export type LeadFilters = {
  search: string;
  status: string;
  source: string;
  assignedTo: string;
  page: number;
  pageSize: number;
};

export type FollowupFeedItem = LeadFollowup & {
  lead: Pick<Lead, "id" | "student_name">;
};

function safeSearchValue(value: string) {
  return value
    .trim()
    .slice(0, 100)
    .replace(/[^\p{L}\p{N}\s@+._-]/gu, " ");
}

export async function isLeadWorkflowReady(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("lead_workflow_ready");

  if (error) {
    console.error("Lead workflow readiness check failed.", error.code ?? "unknown");
    return false;
  }

  return data === true;
}

export async function getLeads(
  filters: LeadFilters,
  role: "admin" | "hr_manager" | "staff",
  userId: string,
): Promise<LeadListResult> {
  if (!(await isLeadWorkflowReady())) {
    return { ok: false };
  }
  const supabase = await createClient();
  let query = supabase.from("leads").select(LEAD_SELECT, { count: "exact" });

  if (role === "staff") {
    query = query.eq("assigned_to", userId);
  } else if (filters.assignedTo === "unassigned") {
    query = query.is("assigned_to", null);
  } else if (filters.assignedTo) {
    query = query.eq("assigned_to", filters.assignedTo);
  }
  if (filters.source) {
    query = query.eq("source", filters.source);
  }
  if (
    filters.status === "new" ||
    filters.status === "contacted" ||
    filters.status === "qualified" ||
    filters.status === "unqualified" ||
    filters.status === "converted"
  ) {
    query = query.eq("status", filters.status);
  }
  const search = safeSearchValue(filters.search);
  if (search) {
    const pattern = `*${search}*`;
    query = query.or(
      `student_name.ilike.${pattern},student_email.ilike.${pattern},student_phone.ilike.${pattern},course_interest.ilike.${pattern}`,
    );
  }

  const from = (filters.page - 1) * filters.pageSize;
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, from + filters.pageSize - 1);

  if (error) {
    console.error("Lead list query failed.", error.code ?? "unknown");
    return { ok: false };
  }
  const parsed = leadSchema.array().safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Lead list contains invalid data.");
    return { ok: false };
  }

  return { ok: true, leads: parsed.data, count: count ?? 0 };
}

export async function getLeadSources(): Promise<
  { ok: true; sources: string[] } | { ok: false; sources: [] }
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select("source")
    .not("source", "is", null)
    .order("source")
    .limit(500);
  if (error) {
    console.error("Lead sources query failed.", error.code ?? "unknown");
    return { ok: false, sources: [] };
  }
  return {
    ok: true,
    sources: [...new Set((data ?? []).map((row) => row.source).filter((value): value is string => Boolean(value?.trim())))]
      .slice(0, 100),
  };
}

export async function getLead(id: string): Promise<Lead | null> {
  if (!(await isLeadWorkflowReady())) {
    return null;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select(LEAD_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Lead query failed.", error.code ?? "unknown");
    return null;
  }

  const parsed = leadSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function getLeadFollowups(
  leadId: string,
): Promise<{ ok: true; followups: LeadFollowup[] } | { ok: false }> {
  if (!(await isLeadWorkflowReady())) {
    return { ok: false };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_followups")
    .select(FOLLOWUP_SELECT)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Lead follow-up query failed.", error.code ?? "unknown");
    return { ok: false };
  }
  const parsed = leadFollowupSchema.array().safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Lead follow-up list contains invalid data.");
    return { ok: false };
  }
  return { ok: true, followups: parsed.data };
}

export async function getFollowupFeed(
  page: number,
  pageSize: number,
): Promise<
  | { ok: true; items: FollowupFeedItem[]; count: number }
  | { ok: false }
> {
  if (!(await isLeadWorkflowReady())) {
    return { ok: false };
  }
  const supabase = await createClient();
  const from = (page - 1) * pageSize;
  const { data, error, count } = await supabase
    .from("lead_followups")
    .select(FOLLOWUP_SELECT, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) {
    console.error("Follow-up feed query failed.", error.code ?? "unknown");
    return { ok: false };
  }
  const parsedFollowups = leadFollowupSchema.array().safeParse(data ?? []);
  if (!parsedFollowups.success) {
    console.error("Follow-up feed contains invalid data.");
    return { ok: false };
  }
  if (parsedFollowups.data.length === 0) {
    return { ok: true, items: [], count: count ?? 0 };
  }

  const leadIds = [...new Set(parsedFollowups.data.map((followup) => followup.lead_id))];
  const { data: leads, error: leadsError } = await supabase
    .from("leads")
    .select("id, student_name")
    .in("id", leadIds);

  if (leadsError) {
    console.error("Follow-up lead names query failed.", leadsError.code ?? "unknown");
    return { ok: false };
  }

  const namesById = new Map((leads ?? []).map((lead) => [lead.id, lead.student_name]));
  if (namesById.size !== leadIds.length) {
    console.error("Follow-up feed references leads unavailable to the current role.");
    return { ok: false };
  }
  const items = parsedFollowups.data.flatMap((followup) => {
    const studentName = namesById.get(followup.lead_id);
    return studentName
      ? [{ ...followup, lead: { id: followup.lead_id, student_name: studentName } }]
      : [];
  });

  return { ok: true, items, count: count ?? 0 };
}

export async function getStaffAssignees(): Promise<
  { ok: true; staff: StaffAssignee[] } | { ok: false }
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, work_email, employment_status")
    .eq("role", "staff")
    .in("employment_status", ["active", "on_leave"])
    .order("first_name");

  if (error) {
    console.error("Lead assignee query failed.", error.code ?? "unknown");
    return { ok: false };
  }
  const parsed = staffAssigneeSchema.array().safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Lead assignee query contains invalid data.");
    return { ok: false };
  }
  return { ok: true, staff: parsed.data };
}

export async function getStaffAssignee(
  id: string | null,
): Promise<StaffAssignee | null> {
  if (!id) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, work_email, employment_status")
    .eq("id", id)
    .eq("role", "staff")
    .maybeSingle();

  if (error) {
    console.error("Lead assignee profile query failed.", error.code ?? "unknown");
    return null;
  }
  const parsed = staffAssigneeSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
