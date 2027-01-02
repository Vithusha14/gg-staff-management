const COLOMBO_OFFSET_MS = 330 * 60_000;

export type EodReportReminder = {
  workDate: string;
  remindAt: string;
  title: string;
  body: string;
};

function colomboParts(now: Date) {
  const shifted = new Date(now.getTime() + COLOMBO_OFFSET_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay(),
    time: shifted.toISOString().slice(11, 16),
  };
}

/** Monday–Friday from 5:15 PM, Saturday from 12:45 PM, Sri Lanka time. Sunday is off. */
export function eodReportReminder(now = new Date()): EodReportReminder | null {
  const { date, weekday, time } = colomboParts(now);
  const weekdayDue = weekday >= 1 && weekday <= 5 && time >= "17:15";
  const saturdayDue = weekday === 6 && time >= "12:45";
  if (!weekdayDue && !saturdayDue) return null;

  const saturday = weekday === 6;
  return {
    workDate: date,
    remindAt: `${date}T${saturday ? "12:45" : "17:15"}:00+05:30`,
    title: "Submit your end-of-day report",
    body: saturday
      ? "Saturday work ends at 1:00 PM. Please submit your end-of-day report before you check out."
      : "Check-out is at 5:30 PM. Please submit your end-of-day report before you check out.",
  };
}

export function eodReportHref(role: string) {
  return role === "hr_manager" ? "/hr/end-of-day-report" : "/staff/end-of-day-report";
}
