import "server-only";

import { staffProfileSchema, type StaffProfile } from "./types";
import { createClient } from "@/lib/supabase/server";

const STAFF_SELECT =
  "id, role, first_name, last_name, work_email, phone, department, job_title, employment_status, hired_on, created_at";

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
  | { ok: false };

function safeSearchValue(value: string) {
  return value
    .trim()
    .slice(0, 100)
    .replace(/[^\p{L}\p{N}\s@+._-]/gu, " ");
}

export async function getStaffList(
  filters: StaffListFilters,
): Promise<StaffListResult> {
  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select(STAFF_SELECT, { count: "exact" })
    .neq("role", "admin");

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
      `first_name.ilike.${pattern},last_name.ilike.${pattern},work_email.ilike.${pattern},department.ilike.${pattern},job_title.ilike.${pattern}`,
    );
  }

  const from = (filters.page - 1) * filters.pageSize;
  const { data, error, count } = await query
    .order(filters.sort, { ascending: filters.direction === "asc", nullsFirst: false })
    .range(from, from + filters.pageSize - 1);

  if (error) {
    console.error("Staff list query failed.", error.code ?? "unknown");
    return { ok: false };
  }

  const parsedRows = staffProfileSchema.array().safeParse(data ?? []);
  if (!parsedRows.success) {
    console.error("Staff list contains invalid profile data.");
    return { ok: false };
  }

  return { ok: true, rows: parsedRows.data, count: count ?? 0 };
}

export async function getStaffProfile(id: string): Promise<StaffProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(STAFF_SELECT)
    .eq("id", id)
    .neq("role", "admin")
    .maybeSingle();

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
    .neq("role", "admin")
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
