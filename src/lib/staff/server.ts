import "server-only";

import { deriveDaySnapshot, type DaySnapshot } from "./day-status";
import { staffProfileSchema, type StaffProfile } from "./types";
import { TIMEZONE } from "@/lib/staff-daily/types";
import { createClient } from "@/lib/supabase/server";

const STAFF_SELECT =
  "id, role, first_name, last_name, username, work_email, phone, address, avatar_path, department, job_title, position_code, employment_status, hired_on, created_at";

const STAFF_SELECT_NO_EXTRA =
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

  if (error && /address|avatar_path/i.test(error.message ?? "")) {
    let narrower = supabase
      .from("profiles")
      .select(STAFF_SELECT_NO_EXTRA, { count: "exact" })
      .in("role", ["staff", "hr_manager"]);
    if (filters.role === "staff" || filters.role === "hr_manager") {
      narrower = narrower.eq("role", filters.role);
    }
    if (
      filters.status === "active" ||
      filters.status === "on_leave" ||
      filters.status === "inactive" ||
      filters.status === "terminated"
    ) {
      narrower = narrower.eq("employment_status", filters.status);
    }
    if (filters.department) narrower = narrower.eq("department", filters.department);
    if (search) {
      const pattern = `*${search}*`;
      narrower = narrower.or(
        `first_name.ilike.${pattern},last_name.ilike.${pattern},username.ilike.${pattern},work_email.ilike.${pattern},department.ilike.${pattern},job_title.ilike.${pattern}`,
      );
    }
    const retry = await narrower
      .order(filters.sort, { ascending: filters.direction === "asc", nullsFirst: false })
      .range(from, from + filters.pageSize - 1);
    data = (retry.data ?? []).map((row) => ({ ...row, address: null, avatar_path: null }));
    error = retry.error;
    count = retry.count;
  }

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
    data = (retry.data ?? []).map((row) => ({ ...row, username: null, address: null, avatar_path: null }));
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

  if (error && /address|avatar_path/i.test(error.message ?? "")) {
    const retry = await supabase
      .from("profiles")
      .select(STAFF_SELECT_NO_EXTRA)
      .eq("id", id)
      .in("role", ["staff", "hr_manager"])
      .maybeSingle();
    data = retry.data ? { ...retry.data, address: null, avatar_path: null } : null;
    error = retry.error;
  }

  if (error && /username|42703/i.test(error.message ?? "")) {
    const retry = await supabase
      .from("profiles")
      .select(STAFF_SELECT_LEGACY)
      .eq("id", id)
      .in("role", ["staff", "hr_manager"])
      .maybeSingle();
    data = retry.data ? { ...retry.data, username: null, address: null, avatar_path: null } : null;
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

/** Today's live status for the people on the current directory page. Missing tables stay blank. */
export async function getTodaySnapshots(
  people: Pick<StaffProfile, "id" | "employment_status">[],
): Promise<Record<string, DaySnapshot>> {
  if (people.length === 0) return {};
  const supabase = await createClient();
  const ids = people.map((person) => person.id);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE });

  const [attendance, presence, leave] = await Promise.all([
    supabase
      .from("attendance")
      .select("employee_id, check_in_at, check_out_at")
      .eq("work_date", today)
      .in("employee_id", ids),
    supabase.from("staff_presence").select("user_id, work_status, branch").in("user_id", ids),
    supabase
      .from("leave_requests")
      .select("employee_id")
      .in("employee_id", ids)
      .eq("status", "approved")
      .lte("start_date", today)
      .gte("end_date", today),
  ]);

  const attendanceById = new Map(
    ((attendance.data ?? []) as Array<{ employee_id: string; check_in_at: string | null; check_out_at: string | null }>).map(
      (row) => [row.employee_id, row],
    ),
  );
  const presenceById = new Map(
    ((presence.error ? [] : presence.data ?? []) as Array<{ user_id: string; work_status: string | null; branch: string | null }>).map(
      (row) => [row.user_id, row],
    ),
  );
  const onLeave = new Set(
    ((leave.error ? [] : leave.data ?? []) as Array<{ employee_id: string }>).map((row) => row.employee_id),
  );

  const snapshots: Record<string, DaySnapshot> = {};
  for (const person of people) {
    const att = attendanceById.get(person.id);
    const pr = presenceById.get(person.id);
    snapshots[person.id] = deriveDaySnapshot({
      employmentStatus: person.employment_status,
      onApprovedLeave: onLeave.has(person.id),
      checkInAt: att?.check_in_at ?? null,
      checkOutAt: att?.check_out_at ?? null,
      presence: pr?.work_status ?? null,
      branch: pr?.branch ?? null,
    });
  }
  return snapshots;
}
