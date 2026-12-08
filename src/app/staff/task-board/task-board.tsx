"use client";

// src/app/staff/task-board/task-board.tsx

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, LogOut, Plus, Trash2 } from "lucide-react";
import { addTaskAction, deleteTaskAction, markAllDoneAction, setTaskDoneAction } from "./actions";
import { CheckOutControl } from "@/components/attendance/attendance-controls";

export type Rank = 1 | 2 | 3 | 4;
export type BoardTask = { id: string; title: string; done: boolean; rank: Rank };

type Props = {
  tasks: BoardTask[];
  students: number;
  visaActive: number;
  dateLabel: string;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  attendanceId: string | null;
  loadFailed: boolean;
};

const REPORT_HREF = "/staff/dashboard?tab=report";

const GROUPS: { rank: Rank; tag: string; label: string; dot: string; pill: string }[] = [
  {
    rank: 1,
    tag: "P1",
    label: "Critical",
    dot: "bg-rose-500",
    pill: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  },
  {
    rank: 2,
    tag: "P2",
    label: "High priority",
    dot: "bg-amber-500",
    pill: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  },
  {
    rank: 3,
    tag: "P3",
    label: "Medium",
    dot: "bg-sky-500",
    pill: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  },
  {
    rank: 4,
    tag: "P4",
    label: "Low",
    dot: "bg-slate-400",
    pill: "border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
];

const card =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60 sm:p-6";
const input =
  "rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:ring-offset-slate-900";
const ghostBtn =
  "inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

function Ring({ pct }: { pct: number }) {
  const r = 28;
  const c = 2 * Math.PI * r;
  return (
    <svg width="72" height="72" viewBox="0 0 72 72" role="img" aria-label={`${pct}% complete`}>
      <circle cx="36" cy="36" r={r} fill="none" strokeWidth="6" className="stroke-slate-200 dark:stroke-slate-700" />
      <circle
        cx="36"
        cy="36"
        r={r}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (c * pct) / 100}
        transform="rotate(-90 36 36)"
        className="stroke-emerald-500 transition-all duration-500"
      />
      <text x="36" y="41" textAnchor="middle" className="fill-slate-900 text-[13px] font-bold dark:fill-slate-100">
        {pct}%
      </text>
    </svg>
  );
}

export function TaskBoard({
  tasks: initialTasks,
  students,
  visaActive,
  dateLabel,
  checkedInAt,
  checkedOutAt,
  attendanceId,
  loadFailed,
}: Props) {
  const [tasks, setTasks] = useState(initialTasks);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [rank, setRank] = useState<Rank>(2);

  const total = tasks.length;
  const doneCount = tasks.filter((t) => t.done).length;
  const openCount = total - doneCount;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  const urgentOpen = tasks.filter((t) => t.rank === 1 && !t.done).length;

  const state = checkedOutAt ? "out" : checkedInAt ? "in" : "none";
  const bannerTone = {
    none: "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10",
    in: "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10",
    out: "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60",
  }[state];

  const stats = [
    { label: "My students", value: String(students), hint: "Assigned to you", top: "border-t-sky-500" },
    { label: "Urgent today", value: String(urgentOpen), hint: "Open P1 tasks", top: "border-t-rose-500" },
    { label: "Visa active", value: String(visaActive), hint: "Files in visa stages", top: "border-t-amber-500" },
    { label: "Tasks done", value: `${doneCount}/${total}`, hint: "Completed today", top: "border-t-emerald-500" },
  ];

  function toggle(id: string, done: boolean) {
    setError(null);
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done } : t)));
    startTransition(async () => {
      const res = await setTaskDoneAction(id, done);
      if (!res.ok) {
        setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !done } : t)));
        setError(res.message);
      }
    });
  }

  function markAll() {
    const ids = tasks.filter((t) => !t.done).map((t) => t.id);
    if (ids.length === 0) return;
    if (!window.confirm(`Mark all ${ids.length} open tasks as done?`)) return;
    setError(null);
    setTasks((prev) => prev.map((t) => ({ ...t, done: true })));
    startTransition(async () => {
      const res = await markAllDoneAction(ids);
      if (!res.ok) {
        setTasks((prev) => prev.map((t) => (ids.includes(t.id) ? { ...t, done: false } : t)));
        setError(res.message);
      }
    });
  }

  function remove(id: string) {
    setError(null);
    const snapshot = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== id));
    startTransition(async () => {
      const res = await deleteTaskAction(id);
      if (!res.ok) {
        setTasks(snapshot);
        setError(res.message);
      }
    });
  }

  function add() {
    const clean = title.trim();
    if (!clean) return;
    setError(null);
    startTransition(async () => {
      const res = await addTaskAction(clean, rank);
      if (res.ok && res.id) {
        const id = res.id;
        setTasks((prev) => [...prev, { id, title: clean, done: false, rank }]);
        setTitle("");
      } else {
        setError(res.message);
      }
    });
  }

  return (
    <div className="space-y-5">
      {/* Status banner */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 ${bannerTone}`}>
        <div className="flex items-start gap-3">
          {state === "none" ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" aria-hidden />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" aria-hidden />
          )}
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {state === "none"
                ? "You have not checked in yet"
                : state === "in"
                  ? `Checked in at ${checkedInAt}`
                  : "Day completed"}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {dateLabel}
              {state === "none" ? ". Check in to build today's to-do list." : null}
              {state === "in" ? ". File your end-of-day report before leaving." : null}
              {state === "out" ? `. In ${checkedInAt}, out ${checkedOutAt}.` : null}
            </p>
          </div>
        </div>
        {state === "none" ? (
          <Link href="/staff/dashboard" className={primaryBtn}>
            Go to check-in
          </Link>
        ) : null}
        {state === "in" && attendanceId ? <CheckOutControl id={attendanceId} /> : null}
      </div>

      {loadFailed ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          Some of your tasks could not be loaded. Refresh the page or contact HR if this continues.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {error}
        </p>
      ) : null}

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-2xl border border-t-2 border-slate-200 bg-white px-5 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60 ${s.top}`}>
            <p className="text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{s.value}</p>
            <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">{s.label}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{s.hint}</p>
          </div>
        ))}
      </div>

      {/* Board */}
      <section className={card} aria-label="Task board">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Task board</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {doneCount} of {total} completed, {openCount} still open
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" className={ghostBtn} onClick={markAll} disabled={openCount === 0}>
              Mark all done
            </button>
            {state !== "none" ? (
              <Link href={REPORT_HREF} className={primaryBtn}>
                File end-of-day report
              </Link>
            ) : null}
            <Ring pct={pct} />
          </div>
        </div>

        <div
          className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="Tasks completed"
        >
          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>

        {total === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No tasks for today yet. Add your first task below.
          </p>
        ) : (
          <div className="mt-6 space-y-6">
            {GROUPS.map((g) => {
              const items = tasks.filter((t) => t.rank === g.rank);
              if (items.length === 0) return null;
              const groupDone = items.filter((t) => t.done).length;
              return (
                <div key={g.rank}>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                    <span className={`h-2.5 w-2.5 rounded-full ${g.dot}`} aria-hidden />
                    {g.tag} {g.label}
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {groupDone}/{items.length}
                    </span>
                  </h2>
                  <ul className="mt-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {items.map((t) => (
                      <li key={t.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <input
                          id={`task-${t.id}`}
                          type="checkbox"
                          className="h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
                          checked={t.done}
                          onChange={(e) => toggle(t.id, e.target.checked)}
                        />
                        <label
                          htmlFor={`task-${t.id}`}
                          className={`min-w-0 flex-1 cursor-pointer text-sm ${
                            t.done ? "text-slate-400 line-through" : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {t.title}
                        </label>
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${g.pill}`}>{g.tag}</span>
                        <button
                          type="button"
                          onClick={() => remove(t.id)}
                          aria-label={`Remove ${t.title}`}
                          className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:hover:bg-red-500/10"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}

        {/* Add custom task */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-5 dark:border-slate-800">
          <label htmlFor="new-task" className="sr-only">New task title</label>
          <input
            id="new-task"
            className={`${input} min-w-0 flex-1 basis-56`}
            placeholder="Add a custom task"
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
          />
          <label htmlFor="new-rank" className="sr-only">Priority</label>
          <select
            id="new-rank"
            className={input}
            value={rank}
            onChange={(e) => setRank(Number(e.target.value) as Rank)}
          >
            {GROUPS.map((g) => (
              <option key={g.rank} value={g.rank}>
                {g.tag} {g.label}
              </option>
            ))}
          </select>
          <button type="button" className={primaryBtn} onClick={add} disabled={pending || !title.trim()}>
            <Plus className="h-4 w-4" aria-hidden /> Add task
          </button>
        </div>

        {state !== "none" ? (
          <div className="mt-6">
            <Link href={REPORT_HREF} className={`${primaryBtn} w-full`}>
              <LogOut className="h-4 w-4" aria-hidden />
              File end-of-day report
            </Link>
            <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
              Tasks you tick here are filled into the report automatically.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
