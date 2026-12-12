import { connection } from "next/server";
import Link from "next/link";
import { CalendarClock, ListTodo } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { isLeadWorkflowReady } from "@/lib/leads/server";

type ScheduledFollowup = {
  id: string;
  lead_id: string;
  next_followup_at: string;
  notes: string;
};

function colomboDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dayBounds(date: string) {
  const nextDate = new Date(`${date}T00:00:00.000Z`);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const next = nextDate.toISOString().slice(0, 10);
  return {
    from: new Date(`${date}T00:00:00+05:30`).toISOString(),
    to: new Date(`${next}T00:00:00+05:30`).toISOString(),
  };
}

export async function DailyPlanSummary({ userId }: { userId: string }) {
  await connection();
  const supabase = await createClient();
  const bounds = dayBounds(colomboDate());
  const [tasksResult, ready] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, status, due_at")
      .eq("assigned_to", userId)
      .gte("due_at", bounds.from)
      .lt("due_at", bounds.to)
      .order("due_at"),
    isLeadWorkflowReady(),
  ]);
  let followups: ScheduledFollowup[] = [];
  let namesByLead = new Map<string, string>();
  let followupError = false;
  if (ready) {
    const result = await supabase
      .from("lead_followups")
      .select("id, lead_id, next_followup_at, notes")
      .not("next_followup_at", "is", null)
      .gte("next_followup_at", bounds.from)
      .lt("next_followup_at", bounds.to)
      .order("next_followup_at");
    if (result.error) {
      followupError = true;
    } else {
      followups = (result.data ?? []) as ScheduledFollowup[];
      if (followups.length) {
        const { data: leads, error } = await supabase
          .from("leads")
          .select("id, student_name")
          .in("id", [...new Set(followups.map((item) => item.lead_id))]);
        if (error) {
          followupError = true;
        } else {
          namesByLead = new Map((leads ?? []).map((lead) => [lead.id, lead.student_name]));
        }
      }
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700">Daily plan</p>
          <h2 className="mt-1 text-lg font-bold text-slate-900">Today&apos;s tasks and student follow-ups</h2>
          <p className="mt-1 text-sm text-slate-500">Only records with a due time today in the Asia/Colombo calendar are shown.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/staff/task-board" className="text-sm font-semibold text-sky-800 hover:underline">Task board</Link>
          <Link href="/staff/follow-ups" className="text-sm font-semibold text-sky-800 hover:underline">Follow-ups</Link>
        </div>
      </div>
      {tasksResult.error || followupError ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Some daily plan items could not be loaded.</p>
      ) : (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><ListTodo aria-hidden="true" className="size-4 text-sky-700" /> Tasks due today</h3>
            {!tasksResult.data?.length ? <p className="mt-3 text-sm text-slate-500">No assigned tasks have a due time today.</p> : (
              <ul className="mt-3 space-y-2">
                {tasksResult.data.map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="font-medium text-slate-800">{task.title}</span>
                    <span className="shrink-0 capitalize text-xs text-slate-500">{task.status.replaceAll("_", " ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><CalendarClock aria-hidden="true" className="size-4 text-sky-700" /> Scheduled student follow-ups</h3>
            {!ready ? <p className="mt-3 text-sm text-slate-500">Lead follow-ups are unavailable until the database readiness check succeeds.</p> : !followups.length ? <p className="mt-3 text-sm text-slate-500">No scheduled follow-ups are due today.</p> : (
              <ul className="mt-3 space-y-2">
                {followups.map((item) => (
                  <li key={item.id} className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-sm font-medium text-slate-800">{namesByLead.get(item.lead_id) ?? "Assigned student"}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{item.notes}</p>
                    <p className="mt-1 text-xs text-slate-500">{new Date(item.next_followup_at).toLocaleTimeString("en-LK", { timeZone: "Asia/Colombo", hour: "numeric", minute: "2-digit" })}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
