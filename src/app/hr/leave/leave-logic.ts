/**
 * Pure helpers for the HR Leave page (no React, no Supabase).
 * Policy numbers come from the Leave & Attendance Policy (GG-HR-002).
 */

export type Row = Record<string, unknown>;

export function str(row: Row, keys: string[]): string | null {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
  }
  return null;
}

function num(row: Row, keys: string[]): number | null {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
    if (typeof v === "string" && v.trim() !== "" && Number(v) > 0) return Number(v);
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Policy constants                                                    */
/* ------------------------------------------------------------------ */

export const ENTITLEMENT = 21; // 14 annual + 7 casual
export const EMERGENCY_CAP = 6; // per year
export const EMERGENCY_PER_EVENT = 3;

/** Roles listed in the balances table. Edit if you want fewer/more. */
export const REGISTER_ROLES = ["staff", "hr_manager", "admin"];

export const RULES: string[] = [
  "21 paid days a year: 14 annual + 7 casual. Unused leave does not carry over or convert to cash.",
  "Annual leave: apply at least 5 working days before. Casual (incl. minor sickness): at least 1 working day before; a medical certificate for 2+ consecutive days.",
  "Emergency leave: only a funeral or a serious medical emergency (yourself, spouse, child, parent): up to 3 days per event, 6 a year. Tell the CEO before 9:00 am, apply on your first day back, proof within 3 working days or the days are deducted.",
  "Maternity leave: 84 working days, 1 month's notice, medical certificate.",
  "No leave during intake peaks or university deadline weeks unless the CEO approves it.",
  "Half-days count 0.5; a Saturday off counts 0.5; Sundays are not counted.",
  "Unapproved days and days beyond your entitlement cost one full day's pay each: (Basic + Travel Allowance) ÷ 30, from the Travel Allowance first.",
];

/* ------------------------------------------------------------------ */
/* Leave requests                                                      */
/* ------------------------------------------------------------------ */

export type LeaveKind = "annual_casual" | "emergency" | "maternity" | "no_pay";

export type LeaveRequest = {
  id: string;
  employeeId: string;
  type: string;
  kind: LeaveKind;
  start: string;
  end: string;
  days: number;
  reason: string;
  status: string;
  hrRecommendation: string | null;
  hrNote: string | null;
  adminNote: string | null;
  createdAt: string;
};

export function kindOf(type: string): LeaveKind {
  const t = type.toLowerCase();
  if (t.includes("emergency") || t.includes("funeral")) return "emergency";
  if (t.includes("maternity")) return "maternity";
  if (/no[\s_-]?pay|unpaid/.test(t)) return "no_pay";
  return "annual_casual";
}

/** Working days between two dates: Mon–Fri = 1, Saturday = 0.5, Sunday = 0. */
export function countDays(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;

  let total = 0;
  const d = new Date(s);
  for (let i = 0; i < 400 && d <= e; i++) {
    const day = d.getUTCDay();
    if (day !== 0) total += day === 6 ? 0.5 : 1;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return total;
}

export function toRequest(row: Row): LeaveRequest | null {
  const employeeId = str(row, ["employee_id", "user_id", "staff_id"]);
  const start = str(row, ["start_date", "from_date"])?.slice(0, 10);
  const end = (str(row, ["end_date", "to_date"]) ?? start)?.slice(0, 10);
  if (!employeeId || !start || !end) return null;

  const type = str(row, ["leave_type", "type"]) ?? "annual";
  const explicitDays = num(row, ["days", "total_days", "number_of_days", "leave_days"]);

  return {
    id: String(row.id),
    employeeId,
    type,
    kind: kindOf(type),
    start,
    end,
    days: explicitDays ?? countDays(start, end),
    reason: str(row, ["reason"]) ?? "",
    status: str(row, ["status"]) ?? "pending_hr",
    hrRecommendation: str(row, ["hr_recommendation"]),
    hrNote: str(row, ["hr_review_note"]),
    adminNote: str(row, ["admin_decision_note"]),
    createdAt: str(row, ["created_at"]) ?? start,
  };
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

export function personName(row: Row): string {
  const joined = [str(row, ["first_name"]), str(row, ["last_name"])]
    .filter(Boolean)
    .join(" ");
  return joined || str(row, ["full_name", "name", "display_name"]) || "Team member";
}

/** Staff codes look like GG-0003; ignores UUID-style ids. */
export function personCode(row: Row): string | null {
  for (const k of ["employee_code", "employee_id", "staff_code", "employee_no", "staff_id"]) {
    const v = row[k];
    if (typeof v === "string" && /^[A-Za-z]{2,}-?\d+$/.test(v.trim())) return v.trim();
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Balances                                                            */
/* ------------------------------------------------------------------ */

export type Balance = {
  taken: number;
  pending: number;
  pendingAll: number;
  left: number;
  emergencyUsed: number;
  emergencyLeft: number;
  beyond: number;
};

export function computeBalance(
  requests: LeaveRequest[],
  personId: string,
  year: string,
): Balance {
  let taken = 0;
  let pending = 0;
  let pendingAll = 0;
  let emergency = 0;
  let noPay = 0;

  for (const r of requests) {
    if (r.employeeId !== personId || r.start.slice(0, 4) !== year) continue;
    const isPending = r.status === "pending_hr" || r.status === "pending_admin";
    if (isPending) {
      pendingAll += r.days;
      if (r.kind === "annual_casual") pending += r.days;
    }
    if (r.status !== "approved") continue;
    if (r.kind === "annual_casual") taken += r.days;
    else if (r.kind === "emergency") emergency += r.days;
    else if (r.kind === "no_pay") noPay += r.days;
  }

  return {
    taken,
    pending,
    pendingAll,
    left: Math.max(0, ENTITLEMENT - taken),
    emergencyUsed: emergency,
    emergencyLeft: Math.max(0, EMERGENCY_CAP - emergency),
    beyond:
      Math.max(0, taken - ENTITLEMENT) + noPay + Math.max(0, emergency - EMERGENCY_CAP),
  };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function fmtDays(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function fmtDate(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function typeLabel(type: string) {
  const t = type.replace(/[_-]+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Leave";
}

export const STATUS_LABEL: Record<string, string> = {
  pending_hr: "Waiting for HR",
  pending_admin: "Waiting for CEO",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const STATUS_CLASS: Record<string, string> = {
  pending_hr: "bg-amber-500/15 text-amber-400",
  pending_admin: "bg-sky-500/15 text-sky-400",
  approved: "bg-emerald-500/15 text-emerald-400",
  rejected: "bg-rose-500/15 text-rose-400",
  cancelled: "bg-slate-500/15 text-slate-300",
};