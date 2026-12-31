import { connection } from "next/server";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { AdminCalendarBoard, type CalendarCompanyEvent } from "@/components/planner/admin-calendar-board";
import { listAdminCalendarItems } from "@/lib/planner/admin-calendar";
import {
  holidayKindLabel,
  holidaysForMonth,
  type CalendarHoliday,
} from "@/lib/planner/sri-lanka-holidays";
import { createClient } from "@/lib/supabase/server";

function currentMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}`;
}

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function validMonth(value: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= 2000 && year <= 2100;
}

function monthStart(value: string) {
  return new Date(`${value}-01T00:00:00+05:30`).toISOString();
}

function nextMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-LK", { month: "long", year: "numeric", timeZone: "Asia/Colombo" })
    .format(new Date(Date.UTC(year, month - 1, 15)));
}

function colomboDay(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

function weekdayIndex(dateKey: string) {
  return (new Date(`${dateKey}T12:00:00+05:30`).getUTCDay() + 6) % 7;
}

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00+05:30`);
  date.setUTCDate(date.getUTCDate() + days);
  return colomboDay(date.toISOString());
}

function sundayHolidays(month: string, daysInMonth: number): CalendarHoliday[] {
  const items: CalendarHoliday[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    if (weekdayIndex(date) === 6) {
      items.push({
        date,
        name: "Sunday — office closed",
        kind: "sunday",
        note: "Company weekly holiday. Saturday is a half day, not a holiday.",
      });
    }
  }
  return items;
}

function eventDays(event: CalendarCompanyEvent, month: string, daysInMonth: number) {
  const start = colomboDay(event.starts_at);
  const end = event.ends_at ? colomboDay(event.ends_at) : start;
  const monthStartKey = `${month}-01`;
  const monthEndKey = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const from = start < monthStartKey ? monthStartKey : start;
  const to = end > monthEndKey ? monthEndKey : end;
  if (from > to) return [] as string[];
  const keys: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) {
    keys.push(cursor);
    if (keys.length > 40) break;
  }
  return keys;
}

export async function PlannerCalendar({
  requestedMonth,
  ownerId,
}: {
  requestedMonth: string;
  ownerId: string;
}) {
  await connection();
  const month = validMonth(requestedMonth) ? requestedMonth : currentMonth();
  const supabase = await createClient();
  const next = nextMonth(month);
  const [year, monthNumber] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const [eventResult, calendarResult] = await Promise.all([
    supabase
      .from("company_events")
      .select("id, title, starts_at, ends_at")
      .eq("is_active", true)
      .lt("starts_at", monthStart(next))
      .or(`ends_at.is.null,ends_at.gte.${monthStart(month)}`)
      .order("starts_at", { ascending: true })
      .limit(200),
    listAdminCalendarItems({
      ownerId,
      fromDate: `${month}-01`,
      toDate: monthEnd,
    }),
  ]);
  const companyEvents = (eventResult.error ? [] : (eventResult.data ?? [])) as CalendarCompanyEvent[];
  const eventsMissing = Boolean(eventResult.error);

  const firstWeekday = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const days = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (days.length % 7 !== 0) days.push(null);

  const holidays = [...holidaysForMonth(month), ...sundayHolidays(month, daysInMonth)];
  const holidaysByDay: Record<string, CalendarHoliday[]> = {};
  for (const item of holidays) {
    holidaysByDay[item.date] = [...(holidaysByDay[item.date] ?? []), item];
  }
  const eventsByDay: Record<string, CalendarCompanyEvent[]> = {};
  for (const event of companyEvents) {
    for (const key of eventDays(event, month, daysInMonth)) {
      eventsByDay[key] = [...(eventsByDay[key] ?? []), event];
    }
  }

  const prevDate = new Date(Date.UTC(year, monthNumber - 2, 1));
  const previous = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, "0")}`;
  const monthHolidays = holidays
    .filter((item) => item.kind !== "sunday")
    .sort((left, right) => left.date.localeCompare(right.date));
  const sundayCount = holidays.filter((item) => item.kind === "sunday").length;
  const today = todayKey();
  const nationalCovered = month >= "2026-01" && month <= "2027-12";
  const items = calendarResult.ok ? calendarResult.items : [];

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Scheduling"
        title="Calendar"
        description="Your admin tasks, work, and meetings, with Sri Lanka holidays, Poya days, Sunday holidays, and company events."
      />
      <AdminCalendarBoard
        month={month}
        monthLabel={monthLabel(month)}
        previousMonth={previous}
        nextMonth={next}
        days={days}
        today={today}
        holidaysByDay={holidaysByDay}
        eventsByDay={eventsByDay}
        items={items}
        missingTable={!calendarResult.ok && calendarResult.missingTable}
        loadError={!calendarResult.ok ? calendarResult.message : null}
      />
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-5">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">Holidays this month</h3>
        {!nationalCovered ? (
          <p className="mt-2 text-sm text-[var(--text-secondary)]">National holiday names are listed for 2026 and 2027. Sundays still appear as the weekly holiday.</p>
        ) : null}
        {monthHolidays.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-secondary)]">No national public holiday falls in this month. Sundays remain weekly holidays.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {monthHolidays.map((item) => (
              <li key={item.date} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-baseline sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{item.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{holidayKindLabel(item.kind)}{item.note ? ` · ${item.note}` : ""}</p>
                </div>
                <p className="text-xs font-semibold text-[var(--text-secondary)]">{item.date}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          {monthHolidays.length} national holidays · {sundayCount} Sundays · {companyEvents.length} company events. Islamic holidays can move after moon sighting.
        </p>
      </section>
      {eventsMissing ? <p className="text-sm text-[var(--text-secondary)]">Company events could not be loaded, so only national and Sunday holidays are shown.</p> : null}
    </div>
  );
}
