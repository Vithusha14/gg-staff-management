// src/lib/staff-activity.ts
import { TIMEZONE } from "@/app/staff/dashboard/daily-config";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

export type StaffPerson = {
  id: string;
  name: string;
  role: string;
  roleKey: string;
  status: string | null;
};

export type DayRecord = {
  id: string;
  staff: StaffPerson;
  checkInAt: string | null;
  checkOutAt: string | null;
  workMode: string | null;
  isLate: boolean;
  focus: string | null;
  submittedAt: string | null;
  reportStatus: string;
  reviewed: boolean;
  reviewComment: string | null;
  summary: string | null;
  blockers: string | null;
  tomorrow: string | null;
  incomplete: string | null;
  incompleteReason: string | null;
  completion: number | null;
  leads: number | null;
  registrations: number | null;
  offers: number | null;
  declaration: string | null;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  overdue: number;
  doneTasks: string[];
};

export type StaffDay = {
  date: string;
  staff: StaffPerson[];
  records: DayRecord[];
  awaiting: DayRecord[];
  notCheckedIn: StaffPerson[];
  counts: { expected: number; checkedIn: number; submitted: number; late: number };
  loadFailed: boolean;
};

const str = (v: unknown) => (v == null || v === "" ? null : String(v));
const num = (v: unknown) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const int = (v: unknown) => num(v) ?? 0;

export const dayKey = (value: string | Date) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: TIMEZONE });

export const clock = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("en-GB", {
        timeZone: TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "-";

export function isValidDate(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    !Number.isNaN(new Date(`${v}T00:00:00+05:30`).getTime())
  );
}

const nameOf = (p: Row) =>
  [str(p.first_name), str(p.last_name)].filter(Boolean).join(" ") ||
  (str(p.full_name ?? p.name ?? p.display_name) ?? str(p.work_email ?? p.email) ?? "Unnamed");
const roleOf = (p: Row) =>
  (str(p.job_title ?? p.designation ?? p.position ?? p.role) ?? "Staff").replace(/_/g, " ");
const ownerOf = (r: Row) => str(r.employee_id ?? r.staff_id ?? r.user_id ?? r.profile_id);
const isActive = (s: StaffPerson) => !["inactive", "terminated"].includes((s.status ?? "").toLowerCase());

export async function loadStaffDay(date: string): Promise<StaffDay> {
  const supabase = await createClient();
  const start = new Date(`${date}T00:00:00+05:30`).toISOString();
  const end = new Date(new Date(start).getTime() + 24 * 60 * 60 * 1000).toISOString();

  const [profilesRes, reportsRes, tasksRes] = await Promise.all([
    supabase.from("profiles").select("*").neq("role", "admin").limit(500),
    supabase
      .from("staff_daily_attendance")
      .select("*")
      .eq("work_date", date)
      .limit(500),
    supabase
      .from("tasks")
      .select("id,title,assigned_to,completed_at")
      .gte("completed_at", start)
      .lt("completed_at", end)
      .limit(2000),
  ]);

  const staff: StaffPerson[] = ((profilesRes.data ?? []) as Row[])
    .map((p) => ({
      id: String(p.id),
      name: nameOf(p),
      role: roleOf(p),
      roleKey: String(p.role ?? ""),
      status: str(p.employment_status),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(staff.map((s) => [s.id, s]));

  const doneByStaff = new Map<string, string[]>();
  for (const t of (tasksRes.data ?? []) as Row[]) {
    const owner = str(t.assigned_to);
    if (!owner) continue;
    const list = doneByStaff.get(owner) ?? [];
    list.push(str(t.title) ?? "Untitled task");
    doneByStaff.set(owner, list);
  }

  const records: DayRecord[] = ((reportsRes.data ?? []) as Row[]).flatMap((r) => {
    const id = ownerOf(r);
    const person = id ? byId.get(id) : undefined;
    if (!id || !person) return [];
    const status = (str(r.eod_status) ?? "").toLowerCase();
    const submittedAt =
      str(r.eod_submitted_at) ??
      (["submitted", "reviewed", "approved"].includes(status) ? str(r.check_out_at) : null);
    return [
      {
        id: String(r.id),
        staff: person,
        checkInAt: str(r.check_in_at),
        checkOutAt: str(r.check_out_at),
        workMode: str(r.work_mode),
        isLate: r.is_late === true,
        focus: str(r.focus),
        submittedAt,
        reportStatus: status || "draft",
        reviewed: ["reviewed", "approved"].includes(status),
        reviewComment: str(r.eod_review_comment),
        summary: str(r.eod_summary),
        blockers: str(r.eod_blockers),
        tomorrow: str(r.eod_tomorrow),
        incomplete: str(r.eod_incomplete),
        incompleteReason: str(r.eod_incomplete_reason),
        completion: num(r.eod_completion),
        leads: num(r.eod_leads_contacted),
        registrations: num(r.eod_registrations),
        offers: num(r.eod_offers),
        declaration: str(r.eod_declaration),
        total: int(r.eod_total_tasks),
        completed: int(r.eod_completed_tasks),
        inProgress: int(r.eod_in_progress_tasks),
        pending: int(r.eod_pending_tasks),
        overdue: int(r.eod_overdue_tasks),
        doneTasks: doneByStaff.get(id) ?? [],
      },
    ];
  });

  records.sort((a, b) =>
    String(b.submittedAt ?? b.checkInAt ?? "").localeCompare(String(a.submittedAt ?? a.checkInAt ?? "")),
  );

  const checkedIds = new Set(records.map((r) => r.staff.id));
  const active = staff.filter(isActive);

  return {
    date,
    staff,
    records,
    awaiting: records.filter((r) => !r.submittedAt),
    notCheckedIn: active.filter((s) => !checkedIds.has(s.id)),
    counts: {
      expected: active.length,
      checkedIn: records.length,
      submitted: records.filter((r) => r.submittedAt).length,
      late: records.filter((r) => r.isLate).length,
    },
    loadFailed: Boolean(profilesRes.error || reportsRes.error || tasksRes.error),
  };
}
