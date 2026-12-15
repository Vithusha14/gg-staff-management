import "server-only";

import { staffProfileSchema, type StaffProfile } from "./types";
import { createClient } from "@/lib/supabase/server";

const STAFF_SELECT =
  "id, role, first_name, last_name, username, work_email, phone, department, job_title, position_code, employment_status, hired_on, created_at";

const STAFF_SELECT_LEGACY =
  "id, role, first_name, last_name, work_email, phone, department, job_title, position_code, employment_status, hired_on, created_at";

export type StaffListFilters = {
  search: string;
  role: string;
  status: string;
  department: string;
  page: number;
  pageSize: number;
  sort: "last_name" | "work_email" | "department" | "created_at";
  direction: "asc" | "desc";
};

export type StaffListResult =
  | { ok: true; rows: StaffProfile[]; count: number }
  | { ok: false; message?: string };

function safeSearchValue(value: string) {
  return value
    .trim()
    .slice(0, 100)
    .replace(/[^\p{L}\p{N}\s@+._-]/gu, " ");
}

function parseStaffRows(data: unknown[]): StaffProfile[] {
  const rows: StaffProfile[] = [];
  for (const row of data) {
    const parsed = staffProfileSchema.safeParse(row);
    if (parsed.success) {
      rows.push(parsed.data);
      continue;
    }
    console.error(
      "Skipping invalid staff profile row.",
      parsed.error.issues[0]?.path?.join(".") ?? "unknown",
      parsed.error.issues[0]?.message ?? "",
    );
  }
  return rows;
}

export async function getStaffList(
  filters: StaffListFilters,
): Promise<StaffListResult> {
  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select(STAFF_SELECT, { count: "exact" })
    .in("role", ["staff", "hr_manager"]);

  if (filters.role === "staff" || filters.role === "hr_manager") {
    query = query.eq("role", filters.role);
  }
  if (
    filters.status === "active" ||
    filters.status === "on_leave" ||
    filters.status === "inactive" ||
    filters.status === "terminated"
  ) {
    query = query.eq("employment_status", filters.status);
  }
  if (filters.department) {
    query = query.eq("department", filters.department);
  }

  const search = safeSearchValue(filters.search);
  if (search) {
    const pattern = `*${search}*`;
    query = query.or(
      `first_name.ilike.${pattern},last_name.ilike.${pattern},username.ilike.${pattern},work_email.ilike.${pattern},department.ilike.${pattern},job_title.ilike.${pattern}`,
    );
  }

  const from = (filters.page - 1) * filters.pageSize;
  let { data, error, count } = await query
    .order(filters.sort, { ascending: filters.direction === "asc", nullsFirst: false })
    .range(from, from + filters.pageSize - 1);

  if (error && /username|42703/i.test(error.message ?? "")) {
    let legacy = supabase
      .from("profiles")
      .select(STAFF_SELECT_LEGACY, { count: "exact" })
      .in("role", ["staff", "hr_manager"]);
    if (filters.role === "staff" || filters.role === "hr_manager") {
      legacy = legacy.eq("role", filters.role);
    }
    if (
      filters.status === "active" ||
      filters.status === "on_leave" ||
      filters.status === "inactive" ||
      filters.status === "terminated"
    ) {
      legacy = legacy.eq("employment_status", filters.status);
    }
    if (filters.department) legacy = legacy.eq("department", filters.department);
    if (search) {
      const pattern = `*${search}*`;
      legacy = legacy.or(
        `first_name.ilike.${pattern},last_name.ilike.${pattern},work_email.ilike.${pattern},department.ilike.${pattern},job_title.ilike.${pattern}`,
      );
    }
    const retry = await legacy
      .order(filters.sort, {
        ascending: filters.direction === "asc",
        nullsFirst: false,
      })
      .range(from, from + filters.pageSize - 1);
    data = (retry.data ?? []).map((row) => ({ ...row, username: null }));
    error = retry.error;
    count = retry.count;
  }

  if (error) {
    console.error("Staff list query failed.", error.code ?? "unknown", error.message);
    return { ok: false, message: error.message };
  }

  const rows = parseStaffRows(data ?? []);
  return { ok: true, rows, count: count ?? rows.length };
}

export async function getStaffProfile(id: string): Promise<StaffProfile | null> {
  const supabase = await createClient();
  let { data, error } = await supabase
    .from("profiles")
    .select(STAFF_SELECT)
    .eq("id", id)
    .in("role", ["staff", "hr_manager"])
    .maybeSingle();

  if (error && /username|42703/i.test(error.message ?? "")) {
    const retry = await supabase
      .from("profiles")
      .select(STAFF_SELECT_LEGACY)
      .eq("id", id)
      .in("role", ["staff", "hr_manager"])
      .maybeSingle();
    data = retry.data ? { ...retry.data, username: null } : null;
    error = retry.error;
  }

  if (error) {
    console.error("Staff profile query failed.", error.code ?? "unknown");
    return null;
  }

  const parsed = staffProfileSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function getStaffDepartments(): Promise<
  { ok: true; departments: string[] } | { ok: false }
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("department")
    .in("role", ["staff", "hr_manager"])
    .not("department", "is", null)
    .order("department");

  if (error) {
    console.error("Staff department query failed.", error.code ?? "unknown");
    return { ok: false };
  }

  return {
    ok: true,
    departments: [
      ...new Set((data ?? []).map((row) => row.department).filter(Boolean)),
    ] as string[],
  };
}
