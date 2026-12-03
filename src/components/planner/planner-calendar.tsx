import { connection } from "next/server";
import Link from "next/link";
import { CalendarClock, ChevronLeft, ChevronRight } from "lucide-react";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { isLeadWorkflowReady } from "@/lib/leads/server";
import { createClient } from "@/lib/supabase/server";

type PlannerTask = {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_at: string;
};

type PlannerFollowup = {
  id: string;
  lead_id: string;
  notes: string;
  next_followup_at: string;
};

function currentMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}`;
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

export async function PlannerCalendar({ requestedMonth }: { requestedMonth: string }) {
  await connection();
  const month = validMonth(requestedMonth) ? requestedMonth : currentMonth();
  const supabase = await createClient();
  const next = nextMonth(month);
  const [taskResult, readiness] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, status, priority, due_at", { count: "exact" })
      .not("due_at", "is", null)
      .not("status", "in", '("completed","cancelled")')
      .gte("due_at", monthStart(month))
      .lt("due_at", monthStart(next))
      .order("due_at", { ascending: true })
      .limit(500),
    isLeadWorkflowReady(),
  ]);
  const tasks = (taskResult.data ?? []) as PlannerTask[];
  let followups: PlannerFollowup[] = [];
  let followupError = false;
  if (readiness) {
    const result = await supabase
      .from("lead_followups")
      .select("id, lead_id, notes, next_followup_at")
      .not("next_followup_at", "is", null)
      .gte("next_followup_at", monthStart(month))
      .lt("next_followup_at", monthStart(next))
      .order("next_followup_at", { ascending: true })
      .limit(500);
    if (result.error) {
      followupError = true;
    } else {
      followups = (result.data ?? []) as PlannerFollowup[];
    }
  }
  const leadIds = [...new Set(followups.map((item) => item.lead_id))];
  const leadsResult = leadIds.length
    ? await supabase.from("leads").select("id, student_name").in("id", leadIds)
    : { data: [], error: null };
  if (leadsResult.error) followupError = true;
  const leadNames = new Map((leadsResult.data ?? []).map((lead) => [lead.id, lead.student_name]));

  const [year, monthNumber] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const firstWeekday = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const days = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (days.length % 7 !== 0) days.push(null);

  const tasksByDay = new Map<string, PlannerTask[]>();
  for (const task of tasks) {
    const key = colomboDay(task.due_at);
    tasksByDay.set(key, [...(tasksByDay.get(key) ?? []), task]);
  }
  const followupsByDay = new Map<string, PlannerFollowup[]>();
  for (const item of followups) {
    const key = colomboDay(item.next_followup_at);
    followupsByDay.set(key, [...(followupsByDay.get(key) ?? []), item]);
  }
  const prevDate = new Date(Date.UTC(year, monthNumber - 2, 1));
  const previous = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, "0")}`;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Scheduling"
        title="Planner"
        description="Calendar events are drawn from task due dates and scheduled lead follow-ups already stored in the database."
      />
      {taskResult.error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Planner tasks could not be loaded.</p>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 p-4 sm:px-5">
            <Link href={`/admin/planner?month=${previous}`} aria-label="Previous month" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><ChevronLeft aria-hidden="true" className="size-4" /></Link>
            <h3 className="text-lg font-bold text-slate-900">{monthLabel(month)}</h3>
            <Link href={`/admin/planner?month=${next}`} aria-label="Next month" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><ChevronRight aria-hidden="true" className="size-4" /></Link>
          </header>
          <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <div key={day} className="px-1 py-2 text-center text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:px-3 sm:text-xs">{day}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day, index) => {
              const key = day ? `${month}-${String(day).padStart(2, "0")}` : "";
              const dayTasks = key ? tasksByDay.get(key) ?? [] : [];
              const dayFollowups = key ? followupsByDay.get(key) ?? [] : [];
              return (
                <div key={`${key || "blank"}-${index}`} className={`min-h-24 border-b border-r border-slate-100 p-1 sm:min-h-32 sm:p-2 ${day ? "bg-white" : "bg-slate-50/60"}`}>
                  {day ? <p className="text-xs font-bold text-slate-500">{day}</p> : null}
                  <ul className="mt-1 space-y-1">
                    {dayTasks.slice(0, 3).map((task) => (
                      <li key={task.id} title={`${task.title} · ${task.status}`} className="rounded-md bg-sky-50 px-1.5 py-1 text-[10px] leading-4 text-sky-900 sm:text-xs">
                        <span className="font-bold">Task</span><span className="hidden sm:inline"> · {task.title}</span>
                      </li>
                    ))}
                    {dayFollowups.slice(0, 3).map((item) => (
                      <li key={item.id} title={item.notes} className="rounded-md bg-amber-50 px-1.5 py-1 text-[10px] leading-4 text-amber-900 sm:text-xs">
                        <span className="font-bold">Follow-up</span><span className="hidden sm:inline"> · {leadNames.get(item.lead_id) ?? "Lead"}</span>
                      </li>
                    ))}
                    {dayTasks.length + dayFollowups.length > 6 ? <li className="text-[10px] text-slate-500">+{dayTasks.length + dayFollowups.length - 6} more</li> : null}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-4 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-sky-500" /> Tasks</span>
            <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-amber-500" /> Lead follow-ups</span>
            <span className="ml-auto inline-flex items-center gap-1"><CalendarClock aria-hidden="true" className="size-3.5" /> {taskResult.count ?? tasks.length} tasks · {followups.length} follow-ups</span>
          </div>
        </section>
      )}
      {!readiness ? <p className="text-sm text-amber-800">Lead follow-ups are unavailable until the database readiness check succeeds.</p> : null}
      {followupError ? <p role="alert" className="text-sm text-red-700">Some lead follow-up events could not be loaded under your database permissions.</p> : null}
      {(taskResult.count ?? tasks.length) > tasks.length || followups.length >= 500 ? <p className="text-xs text-slate-500">Calendar display is limited to the first 500 records of each type for the selected month.</p> : null}
    </div>
  );
}
