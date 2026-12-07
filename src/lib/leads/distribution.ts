import "server-only";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const settingsSchema = z.object({
  auto_enabled: z.boolean(),
  assignment_method: z.enum(["round_robin", "fewest_open"]),
  max_open_leads: z.number().int(),
  quiet_enabled: z.boolean(),
  quiet_after_hours: z.number().int(),
  quiet_max_reassignments: z.number().int(),
  quiet_schedule_ready: z.boolean(),
  last_assigned_staff_id: z.string().uuid().nullable(),
});

const staffSchema = z.object({
  id: z.string().uuid(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  work_email: z.string().nullable(),
  job_title: z.string().nullable(),
  employment_status: z.enum(["active", "on_leave", "inactive", "terminated"]),
});

const poolSchema = z.object({
  staff_id: z.string().uuid(),
  enabled: z.boolean(),
  max_open_leads: z.number().int().nullable(),
  courses: z.array(z.string()),
  sources: z.array(z.string()),
});

const ruleSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sort_order: z.number().int(),
  enabled: z.boolean(),
  match_source: z.string().nullable(),
  match_course: z.string().nullable(),
  target_staff_ids: z.array(z.string().uuid()),
});

const historySchema = z.object({
  id: z.string().uuid(),
  lead_id: z.string().uuid(),
  previous_assignee: z.string().uuid().nullable(),
  new_assignee: z.string().uuid().nullable(),
  changed_by: z.string().uuid().nullable(),
  changed_at: z.string(),
  assignment_type: z.enum(["manual", "automatic", "quiet"]),
  reason: z.string().nullable(),
  rule_id: z.string().uuid().nullable(),
});

const countSchema = z.object({
  total_open: z.number(),
  unassigned_open: z.number(),
  staff: z.array(z.object({
    staff_id: z.string().uuid(),
    open_leads: z.number(),
  })),
});

const previewAssignmentSchema = z.object({
  lead_id: z.string().uuid(),
  student_name: z.string(),
  assigned_to: z.string().uuid().nullable(),
  assignee_name: z.string().nullable(),
  rule_name: z.string().nullable(),
  outcome: z.string(),
});

export type LeadDistributionSettings = z.infer<typeof settingsSchema>;
export type LeadDistributionStaff = z.infer<typeof staffSchema>;
export type LeadDistributionPoolEntry = z.infer<typeof poolSchema>;
export type LeadDistributionRule = z.infer<typeof ruleSchema>;
export type LeadDistributionPreview =
  | { ok: true; assignments: z.infer<typeof previewAssignmentSchema>[] }
  | { ok: false };

export type LeadAssignmentHistoryItem = z.infer<typeof historySchema> & {
  student_name: string;
  assignee_name: string;
};

export type LeadDistributionData =
  | { ok: true; settings: LeadDistributionSettings; staff: LeadDistributionStaff[]; pool: LeadDistributionPoolEntry[]; rules: LeadDistributionRule[]; counts: z.infer<typeof countSchema>; history: LeadAssignmentHistoryItem[] }
  | { ok: false; migrationRequired: boolean };

export function getDistributionStaffName(
  person: Pick<LeadDistributionStaff, "first_name" | "last_name" | "work_email"> | null,
) {
  if (!person) return "Unassigned";
  return [person.first_name, person.last_name]
    .filter((name): name is string => Boolean(name?.trim()))
    .join(" ") || person.work_email || "Staff member";
}

export async function getLeadDistributionData(): Promise<LeadDistributionData> {
  const supabase = await createClient();
  const [settingsResult, staffResult, poolResult, rulesResult, countsResult, historyResult] =
    await Promise.all([
      supabase
        .from("lead_distribution_settings")
        .select("auto_enabled, assignment_method, max_open_leads, quiet_enabled, quiet_after_hours, quiet_max_reassignments, quiet_schedule_ready, last_assigned_staff_id")
        .eq("singleton", true)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("id, first_name, last_name, work_email, job_title, employment_status")
        .eq("role", "staff")
        .order("first_name"),
      supabase
        .from("lead_distribution_pool")
        .select("staff_id, enabled, max_open_leads, courses, sources")
        .order("staff_id"),
      supabase
        .from("lead_distribution_rules")
        .select("id, name, sort_order, enabled, match_source, match_course, target_staff_ids")
        .order("sort_order")
        .order("id"),
      supabase.rpc("get_lead_distribution_counts"),
      supabase
        .from("lead_assignment_history")
        .select("id, lead_id, previous_assignee, new_assignee, changed_by, changed_at, assignment_type, reason, rule_id")
        .order("changed_at", { ascending: false })
        .limit(20),
    ]);

  const results = [settingsResult, staffResult, poolResult, rulesResult, countsResult, historyResult];
  if (results.some((result) => result.error)) {
    const error = results.find((result) => result.error)?.error;
    if (
      error?.code === "42P01" ||
      error?.code === "42703" ||
      error?.code === "PGRST204" ||
      error?.code === "PGRST205" ||
      error?.code === "PGRST202"
    ) {
      console.error("Lead distribution migration is missing.", error.code, error.message);
      return { ok: false, migrationRequired: true };
    }
    console.error("Lead distribution data query failed.", error?.code ?? "unknown", error?.message ?? "");
    return { ok: false, migrationRequired: false };
  }

  const parsedSettings = settingsSchema.safeParse(settingsResult.data);
  const parsedStaff = staffSchema.array().safeParse(staffResult.data ?? []);
  const parsedPool = poolSchema.array().safeParse(poolResult.data ?? []);
  const parsedRules = ruleSchema.array().safeParse(rulesResult.data ?? []);
  const parsedCounts = countSchema.safeParse(countsResult.data);
  const parsedHistory = historySchema.array().safeParse(historyResult.data ?? []);
  if (
    !parsedSettings.success ||
    !parsedStaff.success ||
    !parsedPool.success ||
    !parsedRules.success ||
    !parsedCounts.success ||
    !parsedHistory.success
  ) {
    console.error("Lead distribution data contains invalid database values.");
    return { ok: false, migrationRequired: false };
  }

  const leadIds = [...new Set(parsedHistory.data.map((item) => item.lead_id))];
  const profileIds = [...new Set(parsedHistory.data.flatMap((item) => [
    ...(item.new_assignee ? [item.new_assignee] : []),
    ...(item.previous_assignee ? [item.previous_assignee] : []),
  ]))];
  const [leadNamesResult, profileNamesResult] = await Promise.all([
    leadIds.length
      ? supabase.from("leads").select("id, student_name").in("id", leadIds)
      : Promise.resolve({ data: [], error: null }),
    profileIds.length
      ? supabase.from("profiles").select("id, first_name, last_name, work_email").in("id", profileIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (leadNamesResult.error || profileNamesResult.error) {
    console.error(
      "Lead distribution history names query failed.",
      leadNamesResult.error?.code ?? profileNamesResult.error?.code ?? "unknown",
    );
    return { ok: false, migrationRequired: false };
  }

  const leadNames = new Map((leadNamesResult.data ?? []).map((lead) => [lead.id, lead.student_name]));
  const staffById = new Map(parsedStaff.data.map((person) => [person.id, person]));
  const historyProfiles = new Map(
    (profileNamesResult.data ?? []).map((person) => [person.id, {
      ...person,
      employment_status: "active" as const,
    }]),
  );
  const history = parsedHistory.data.map((item) => ({
    ...item,
    student_name: leadNames.get(item.lead_id) ?? "Lead record unavailable",
    assignee_name: getDistributionStaffName(
      item.new_assignee
        ? staffById.get(item.new_assignee) ?? historyProfiles.get(item.new_assignee) ?? null
        : null,
    ),
  }));

  return {
    ok: true,
    settings: parsedSettings.data,
    staff: parsedStaff.data,
    pool: parsedPool.data,
    rules: parsedRules.data,
    counts: parsedCounts.data,
    history,
  };
}

export async function getDistributionPreview() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("distribute_leads", {
    _lead_ids: null,
    _dry_run: true,
    _quiet_only: false,
  });
  if (error) {
    console.error("Lead distribution dry run failed.", error.code ?? "unknown");
    return { ok: false as const };
  }
  const parsed = previewAssignmentSchema.array().safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Lead distribution dry run returned invalid values.");
    return { ok: false as const };
  }
  return { ok: true as const, assignments: parsed.data };
}