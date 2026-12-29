// src/lib/staff-monitoring.ts
// Read-only loader for the admin Staff Activity ("Staff Monitoring") page.
// Every value comes from existing tables; anything the schema does not record
// (device, battery, network, photos, GPS) is deliberately not represented here.
import { TIMEZONE } from "@/app/staff/dashboard/daily-config";
import { getPositionDefinition } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

export type MonitorStatus = "present" | "remote" | "field" | "absent";

export type MonitorStaff = {
  id: string;
  name: string;
  initials: string;
  position: string;
  department: string | null;
  status: MonitorStatus;
  isLate: boolean;
  online: boolean;
  checkInAt: string | null;
  checkOutAt: string | null;
  workMode: string | null;
  presence: string | null;
  branch: string | null;
  locationLabel: string;
  focus: string | null;
  reportStatus: string | null;
  reportSubmittedAt: string | null;
};

export type HistoryDay = {
  date: string;
  workMode: string | null;
  checkInAt: string | null;
  isLate: boolean;
};

export type MonitoringData = {
  date: string;
  staff: MonitorStaff[];
  counts: { total: number; present: number; remote: number; field: number; absent: number; late: number };
  compliance: { checkedIn: number; presenceUpdated: number; reportsFiled: number; checkedOut: number };
  history: Map<string, HistoryDay[]>;
  historyDates: string[];
  loadFailed: boolean;
};

const str = (v: unknown) => (v == null || v === "" ? null : String(v));

export const MODE_LABELS: Record<string, string> = {
  office: "Office",
  remote: "Work from home",
  other: "Other location",
};

export const PRESENCE_LABELS: Record<string, string> = {
  available: "Available",
  busy: "Busy",
  in_meeting: "In a meeting",
  remote: "Remote",
  at_vfs: "At VFS",
  field_visit: "Field visit",
  lunch: "Lunch",
  prayer: "Prayer",
  break: "Break",
  checked_out: "Checked out",
};

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toLocaleDateString("en-CA", { timeZone: TIMEZONE });
}

function nameOf(p: Row) {
  return (
    [str(p.first_name), str(p.last_name)].filter(Boolean).join(" ") ||
    str(p.work_email) ||
    str(p.username) ||
    "Unnamed"
  );
}

function initialsOf(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  );
}

export async function loadStaffMonitoring(date: string): Promise<MonitoringData> {
  const supabase = await createClient();
  const historyStart = addDays(date, -6);

  const [profilesRes, attendanceRes, presenceRes, historyRes, checkinsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, first_name, last_name, work_email, username, job_title, department, position_code, role, employment_status")
      .in("role", ["staff", "hr_manager"])
      .limit(500),
    supabase
      .from("staff_daily_attendance")
      .select("user_id, check_in_at, check_out_at, work_mode, is_late, focus, eod_status, eod_submitted_at")
      .eq("work_date", date)
      .limit(1000),
    supabase.from("staff_presence").select("user_id, work_status, branch, updated_at").limit(1000),
    supabase
      .from("staff_daily_attendance")
      .select("user_id, work_date, work_mode, check_in_at, is_late")
      .gte("work_date", historyStart)
      .lte("work_date", date)
      .limit(5000),
    supabase.from("attendance").select("employee_id, check_in_at, check_out_at").eq("work_date", date).limit(1000),
  ]);

  const profiles = ((profilesRes.data ?? []) as Row[]).filter(
    (p) => !["inactive", "terminated"].includes((str(p.employment_status) ?? "").toLowerCase()),
  );
  const attendance = new Map<string, Row>();
  for (const r of (attendanceRes.data ?? []) as Row[]) {
    const id = str(r.user_id);
    if (id) attendance.set(id, r);
  }
  // Check-in and check-out are first recorded in attendance; the daily row can lag behind or be missing.
  for (const r of (checkinsRes.error ? [] : checkinsRes.data ?? []) as Row[]) {
    const id = str(r.employee_id);
    if (!id) continue;
    const daily = attendance.get(id);
    attendance.set(id, {
      ...daily,
      user_id: id,
      check_in_at: daily?.check_in_at ?? r.check_in_at,
      check_out_at: r.check_out_at ?? daily?.check_out_at ?? null,
    });
  }
  const presenceMap = new Map<string, Row>();
  for (const r of (presenceRes.data ?? []) as Row[]) {
    const id = str(r.user_id);
    if (id) presenceMap.set(id, r);
  }

  const dayStart = new Date(`${date}T00:00:00+05:30`).getTime();
  const dayEnd = dayStart + 24 * 60 * 60 * 1000;

  const staff: MonitorStaff[] = profiles
    .map((p) => {
      const id = String(p.id);
      const a = attendance.get(id);
      const pr = presenceMap.get(id);
      const presenceFresh =
        pr?.updated_at != null &&
        new Date(String(pr.updated_at)).getTime() >= dayStart &&
        new Date(String(pr.updated_at)).getTime() < dayEnd;
      const presence = presenceFresh ? str(pr?.work_status) : null;
      const branch = presenceFresh ? str(pr?.branch) : null;
      const workMode = str(a?.work_mode);
      const checkInAt = str(a?.check_in_at);
      const checkOutAt = str(a?.check_out_at);
      const name = nameOf(p);

      let status: MonitorStatus = "absent";
      if (a) {
        if (presence === "field_visit" || presence === "at_vfs") status = "field";
        else if (workMode === "remote") status = "remote";
        else status = "present";
      }

      const modeLabel = workMode ? (MODE_LABELS[workMode] ?? workMode) : null;
      const locationLabel = !a
        ? "Not checked in"
        : [branch && workMode !== "remote" ? branch : null, modeLabel].filter(Boolean).join(" · ") || "Checked in";

      return {
        id,
        name,
        initials: initialsOf(name),
        position:
          getPositionDefinition(str(p.position_code))?.name ?? str(p.job_title) ?? "Staff",
        department: str(p.department),
        status,
        isLate: a?.is_late === true,
        online: Boolean(a && checkInAt && !checkOutAt && presence !== "checked_out"),
        checkInAt,
        checkOutAt,
        workMode,
        presence,
        branch,
        locationLabel,
        focus: str(a?.focus),
        reportStatus: a ? (str(a.eod_status) ?? "draft") : null,
        reportSubmittedAt: str(a?.eod_submitted_at),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const count = (s: MonitorStatus) => staff.filter((x) => x.status === s).length;
  const submitted = (s: MonitorStaff) =>
    Boolean(s.reportSubmittedAt) || ["submitted", "reviewed", "approved", "under_review"].includes(s.reportStatus ?? "");

  const history = new Map<string, HistoryDay[]>();
  for (const r of (historyRes.data ?? []) as Row[]) {
    const id = str(r.user_id);
    const day = str(r.work_date);
    if (!id || !day) continue;
    const list = history.get(id) ?? [];
    list.push({ date: day, workMode: str(r.work_mode), checkInAt: str(r.check_in_at), isLate: r.is_late === true });
    history.set(id, list);
  }
  const historyDates = Array.from({ length: 7 }, (_, i) => addDays(date, -i));

  return {
    date,
    staff,
    counts: {
      total: staff.length,
      present: count("present"),
      remote: count("remote"),
      field: count("field"),
      absent: count("absent"),
      late: staff.filter((s) => s.isLate).length,
    },
    compliance: {
      checkedIn: staff.filter((s) => s.status !== "absent").length,
      presenceUpdated: staff.filter((s) => s.presence).length,
      reportsFiled: staff.filter(submitted).length,
      checkedOut: staff.filter((s) => s.checkOutAt).length,
    },
    history,
    historyDates,
    loadFailed: Boolean(profilesRes.error || attendanceRes.error || presenceRes.error || historyRes.error),
  };
}
