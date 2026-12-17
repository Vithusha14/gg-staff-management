import { LATE_AFTER, TIMEZONE } from "@/lib/staff-daily/types";

export type DayKind =
  | "present"
  | "late"
  | "break"
  | "remote"
  | "field"
  | "leave"
  | "logged_out"
  | "away";

export type DaySnapshot = {
  kind: DayKind;
  label: string;
  time: string | null;
  place: string | null;
};

const LABELS: Record<DayKind, string> = {
  present: "Present",
  late: "Late",
  break: "Break",
  remote: "Remote",
  field: "On field",
  leave: "On leave",
  logged_out: "Logged out",
  away: "Not in",
};

export const DAY_STATUS_STYLES: Record<DayKind, string> = {
  present: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300",
  late: "bg-amber-500/15 text-amber-800 ring-amber-500/30 dark:text-amber-200",
  break: "bg-orange-500/15 text-orange-800 ring-orange-500/30 dark:text-orange-200",
  remote: "bg-sky-500/15 text-sky-800 ring-sky-500/30 dark:text-sky-200",
  field: "bg-violet-500/15 text-violet-800 ring-violet-500/30 dark:text-violet-200",
  leave: "bg-rose-500/15 text-rose-800 ring-rose-500/30 dark:text-rose-200",
  logged_out: "bg-slate-500/15 text-slate-600 ring-slate-500/30 dark:text-slate-300",
  away: "bg-slate-500/10 text-slate-500 ring-slate-500/20 dark:text-slate-400",
};

function clock(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function deriveDaySnapshot(input: {
  employmentStatus: string;
  onApprovedLeave: boolean;
  checkInAt: string | null;
  checkOutAt: string | null;
  presence: string | null;
  branch: string | null;
}): DaySnapshot {
  const checkedOut = Boolean(input.checkOutAt) || input.presence === "checked_out";
  const checkInClock = clock(input.checkInAt);
  const place = input.branch?.trim() || null;

  if (!input.checkInAt && (input.onApprovedLeave || input.employmentStatus === "on_leave")) {
    return { kind: "leave", label: LABELS.leave, time: null, place };
  }
  if (checkedOut) {
    return {
      kind: "logged_out",
      label: LABELS.logged_out,
      time: clock(input.checkOutAt) ?? checkInClock,
      place,
    };
  }
  if (input.presence === "break" || input.presence === "lunch" || input.presence === "prayer") {
    return { kind: "break", label: LABELS.break, time: checkInClock, place };
  }
  if (input.presence === "remote" || input.presence === "at_vfs") {
    return { kind: "remote", label: LABELS.remote, time: checkInClock, place: place ?? "Remote" };
  }
  if (input.presence === "field_visit") {
    return { kind: "field", label: LABELS.field, time: checkInClock, place: place ?? "Field" };
  }
  if (input.checkInAt) {
    const late = checkInClock != null && checkInClock > LATE_AFTER;
    return {
      kind: late ? "late" : "present",
      label: late ? LABELS.late : LABELS.present,
      time: checkInClock,
      place: place ?? "Office",
    };
  }
  if (input.presence === "available" || input.presence === "busy" || input.presence === "in_meeting") {
    return { kind: "present", label: LABELS.present, time: null, place: place ?? "Office" };
  }
  return { kind: "away", label: LABELS.away, time: null, place };
}
