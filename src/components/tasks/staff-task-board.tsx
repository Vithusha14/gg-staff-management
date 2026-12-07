"use client";

import { useMemo, useState } from "react";
import { TaskProgressForm } from "@/components/tasks/task-forms";

export type StaffBoardTask = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  progress_percent: number;
  due_at: string | null;
  created_at: string;
};

const todayKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(date);
const isDone = (status: string) => ["completed", "done", "complete", "closed", "cancelled"].includes(status);

export function StaffTaskBoard({ tasks }: { tasks: StaffBoardTask[] }) {
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [scope, setScope] = useState("today");
  const today = todayKey(new Date());

  const filtered = useMemo(() => tasks.filter((task) => {
    const matchesSearch = `${task.title} ${task.description ?? ""}`.toLocaleLowerCase().includes(search.toLocaleLowerCase());
    const matchesPriority = !priority || task.priority === priority;
    const taskDate = todayKey(new Date(task.due_at ?? task.created_at));
    const overdue = Boolean(task.due_at && new Date(task.due_at).getTime() < Date.now() && !isDone(task.status));
    return matchesSearch && matchesPriority && (scope === "all" || taskDate === today || overdue);
  }), [tasks, search, priority, scope, today]);

  const overdue = filtered.filter((task) => task.due_at && new Date(task.due_at).getTime() < Date.now() && !isDone(task.status));
  const active = filtered.filter((task) => !overdue.includes(task) && ["in_progress", "blocked"].includes(task.status));
  const done = filtered.filter((task) => ["completed", "done", "complete", "closed"].includes(task.status));
  const todo = filtered.filter((task) => !overdue.includes(task) && !active.includes(task) && !done.includes(task));
  const todayTasks = tasks.filter((task) => todayKey(new Date(task.due_at ?? task.created_at)) === today);
  const todayDone = todayTasks.filter((task) => isDone(task.status)).length;
  const percent = todayTasks.length ? Math.round((todayDone / todayTasks.length) * 100) : 0;

  const groups = [
    ["Overdue", overdue],
    ["To Do", todo],
    ["In Progress", active],
    ["Completed", done],
  ] as const;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><h2 className="font-bold text-slate-900 dark:text-slate-100">Today&apos;s progress</h2><p className="text-sm text-slate-500">{todayDone} of {todayTasks.length} tasks complete</p></div>
          <div className="text-2xl font-bold text-sky-700 dark:text-sky-300">{percent}%</div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-sky-600" style={{ width: `${percent}%` }} /></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks" aria-label="Search tasks" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <select value={priority} onChange={(event) => setPriority(event.target.value)} aria-label="Filter by priority" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
            <option value="">All priorities</option><option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
          </select>
          <select value={scope} onChange={(event) => setScope(event.target.value)} aria-label="Task date range" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
            <option value="today">Today and overdue</option><option value="all">All tasks</option>
          </select>
        </div>
      </section>
      {groups.map(([title, groupTasks]) => (
        <section key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
          <h2 className="font-bold text-slate-900 dark:text-slate-100">{title} <span className="text-sm font-medium text-slate-500">({groupTasks.length})</span></h2>
          {groupTasks.length ? <div className="mt-3 space-y-3">{groupTasks.map((task) => (
            <article key={task.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h3 className="font-semibold text-slate-900 dark:text-slate-100">{task.title}</h3>{task.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{task.description}</p> : null}
                  <p className="mt-1 text-xs text-slate-500">{task.due_at ? `Due ${new Date(task.due_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}` : "No due date"} · {task.priority}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-200">{task.status.replaceAll("_", " ")}</span>
              </div>
              <div className="mt-3"><TaskProgressForm id={task.id} status={task.status} progress={task.progress_percent} /></div>
            </article>
          ))}</div> : <p className="mt-3 text-sm text-slate-500">No tasks in this section.</p>}
        </section>
      ))}
    </div>
  );
}
