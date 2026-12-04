import "server-only";

import { LEAD_STATUSES } from "@/lib/leads/types";
import { createClient } from "@/lib/supabase/server";

export type LeadReportFilters = {
  from: string;
  to: string;
  status: string;
  department: string;
};

export type LeadReportRow = {
  id: string;
  student_name: string;
  student_email: string | null;
  student_phone: string | null;
  course_interest: string | null;
  source: string | null;
  status: string;
  created_at: string;
  assigned_to: string | null;
};

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function colomboDayStart(value: string) {
  return new Date(`${value}T00:00:00+05:30`).toISOString();
}

function nextDay(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function parseLeadReportFilters(params: URLSearchParams): LeadReportFilters {
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const status = params.get("status") ?? "";
  const department = (params.get("department") ?? "").trim().slice(0, 80);
  return {
    from: isDate(from) ? from : "",
    to: isDate(to) ? to : "",
    status: LEAD_STATUSES.includes(status as (typeof LEAD_STATUSES)[number]) ? status : "",
    department: department.replace(/[^\p{L}\p{N}\s&'().-]/gu, ""),
  };
}

export async function getFilteredLeadRows(
  filters: LeadReportFilters,
  limit: number,
  offset = 0,
): Promise<
  | { ok: true; rows: LeadReportRow[] }
  | { ok: false }
> {
  const supabase = await createClient();
  let assignedStaffIds: string[] | null = null;
  if (filters.department) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("role", "staff")
      .eq("department", filters.department);
    if (error) {
      console.error("Lead report department filter failed.", error.code ?? "unknown");
      return { ok: false };
    }
    assignedStaffIds = (data ?? []).map((profile) => profile.id);
    if (!assignedStaffIds.length) return { ok: true, rows: [] };
  }

  let query = supabase
    .from("leads")
    .select("id, student_name, student_email, student_phone, course_interest, source, status, created_at, assigned_to")
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(offset, offset + limit - 1);
  if (filters.from) query = query.gte("created_at", colomboDayStart(filters.from));
  if (filters.to) query = query.lt("created_at", colomboDayStart(nextDay(filters.to)));
  if (filters.status) query = query.eq("status", filters.status);
  if (assignedStaffIds) query = query.in("assigned_to", assignedStaffIds);

  const { data, error } = await query;
  if (error) {
    console.error("Filtered lead report query failed.", error.code ?? "unknown");
    return { ok: false };
  }
  return { ok: true, rows: data ?? [] };
}

export async function getLeadReportDepartments() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("department")
    .eq("role", "staff")
    .not("department", "is", null)
    .order("department")
    .limit(500);
  if (error) {
    console.error("Lead report departments query failed.", error.code ?? "unknown");
    return { ok: false as const, departments: [] };
  }
  return {
    ok: true as const,
    departments: [...new Set((data ?? []).map((row) => row.department).filter((value): value is string => Boolean(value)))],
  };
}
