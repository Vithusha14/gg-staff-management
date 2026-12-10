"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Columns3,
  FileText,
  LayoutGrid,
  Plus,
  Trash2,
} from "lucide-react";
import { addTaskAction, deleteTaskAction, markAllDoneAction, setTaskDoneAction } from "./actions";

export type Rank = 1 | 2 | 3 | 4;
export type BoardTask = {
  id: string;
  title: string;
  done: boolean;
  rank: Rank;
  status?: string;
  category?: string | null;
  due?: string | null;
  workDate?: string | null;
  assigneeId?: string | null;
  assigneeName?: string | null;
  createdAt?: string | null;
};

type Props = {
  tasks: BoardTask[];
  students: number;
  visaActive: number;
  dateLabel: string;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  attendanceId: string | null;
  loadFailed: boolean;
  pendingCount?: number;
  inProgressCount?: number;
  blockedCount?: number;
  today: string;
};

type ViewMode = "grid" | "board" | "schedule" | "charts" | "matrix";
type ProgressFilter = "all" | "past" | "current" | "upcoming";

const REPORT_HREF = "/staff/end-of-day-report";

const MATRIX: { rank: Rank; title: string; hint: string; cell: string; badge: string }[] = [
  { rank: 1, title: "Must do", hint: "Critical", cell: "border-emerald-300 bg-emerald-50/80 dark:border-emerald-500/40 dark:bg-emerald-500/10", badge: "bg-emerald-600 text-white" },
  { rank: 2, title: "Should do", hint: "High", cell: "border-amber-300 bg-amber-50/80 dark:border-amber-500/40 dark:bg-amber-500/10", badge: "bg-amber-500 text-white" },
  { rank: 3, title: "Nice to have", hint: "Medium", cell: "border-sky-300 bg-sky-50/70 dark:border-sky-500/40 dark:bg-sky-500/10", badge: "bg-sky-600 text-white" },
  { rank: 4, title: "Later", hint: "Low", cell: "border-rose-300 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-500/10", badge: "bg-rose-500 text-white" },
];

const card = "rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/60";
const input =
  "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const primaryBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60";
const ghostBtn =
  "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

function dayKey(value: string | Date | null | undefined, fallbackToday: string) {
  if (!value) return null;
  try {
    return new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
  } catch {
    return fallbackToday;
  }
}

function progressBucket(task: BoardTask, today: string): "past" | "current" | "upcoming" {
  if (task.done || ["completed", "done", "complete", "closed"].includes(String(task.status ?? "").toLowerCase())) {
    return "past";
  }
  if (String(task.status) === "in_progress" || String(task.status) === "blocked") return "current";
  const due = dayKey(task.due ?? task.workDate, today);
  // Overdue not-started stays visible under current for action; future due = upcoming.
  if (due && due < today) return "current";
  return "upcoming";
}

function statusLabel(task: BoardTask) {
  if (task.done) return "Completed";
  if (task.status === "in_progress") return "In progress";
  if (task.status === "blocked") return "Blocked";
  return "Not started";
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]">
        <span className="font-medium text-slate-700 dark:text-slate-200">{label}</span>
        <span className="tabular-nums text-slate-500">{value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function TaskBoard({
  tasks: initialTasks,
  students,
  visaActive,
  dateLabel,
  checkedInAt,
  checkedOutAt,
  attendanceId: _attendanceId,
  loadFailed,
  pendingCount,
  inProgressCount,
  blockedCount,
  today,
}: Props) {
  void _attendanceId;
  const [tasks, setTasks] = useState(initialTasks);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [rank, setRank] = useState<Rank>(2);
  const [view, setView] = useState<ViewMode>("grid");
  const [progress, setProgress] = useState<ProgressFilter>("all");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");

  const total = tasks.length;
  const doneCount = tasks.filter((t) => t.done).length;
  const openCount = total - doneCount;
  const pendingValue = pendingCount ?? tasks.filter((t) => !t.done && (t.status ?? "todo") === "todo").length;
  const inProgressValue =
    inProgressCount ?? tasks.filter((t) => !t.done && String(t.status) === "in_progress").length;
  const blockedValue = blockedCount ?? tasks.filter((t) => String(t.status) === "blocked").length;
  const state = checkedOutAt ? "out" : checkedInAt ? "in" : "none";

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      const bucket = progressBucket(t, today);
      if (progress !== "all" && bucket !== progress) return false;
      const due = dayKey(t.due ?? t.workDate, today);
      if (dueFrom && (!due || due < dueFrom)) return false;
      if (dueTo && (!due || due > dueTo)) return false;
      return true;
    });
  }, [tasks, progress, dueFrom, dueTo, today]);

  const byAssignee = useMemo(() => {
    const map = new Map<string, BoardTask[]>();
    for (const t of filtered) {
      const key = t.assigneeName || "Unassigned";
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  const byDate = useMemo(() => {
    const map = new Map<string, BoardTask[]>();
    for (const t of filtered) {
      const key = dayKey(t.due ?? t.workDate ?? t.createdAt, today) ?? "No date";
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered, today]);

  const chartStatus = useMemo(() => {
    const completed = filtered.filter((t) => t.done).length;
    const inProg = filtered.filter((t) => !t.done && t.status === "in_progress").length;
    const notStarted = filtered.filter((t) => !t.done && t.status !== "in_progress" && t.status !== "blocked").length;
    const blocked = filtered.filter((t) => t.status === "blocked").length;
    return { completed, inProg, notStarted, blocked, max: Math.max(completed, inProg, notStarted, blocked, 1) };
  }, [filtered]);

  const chartStaff = useMemo(() => {
    return byAssignee.map(([name, list]) => ({
      name,
      total: list.length,
      done: list.filter((t) => t.done).length,
    }));
  }, [byAssignee]);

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
    const ids = filtered.filter((t) => !t.done).map((t) => t.id);
    if (!ids.length) return;
    setError(null);
    setTasks((prev) => prev.map((t) => (ids.includes(t.id) ? { ...t, done: true } : t)));
    startTransition(async () => {
      const res = await markAllDoneAction(ids);
      if (!res.ok) {
        setTasks((prev) => prev.map((t) => (ids.includes(t.id) ? { ...t, done: false } : t)));
        setError(res.message);
      }
    });
  }

  function remove(id: string) {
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
        setTasks((prev) => [
          ...prev,
          {
            id: res.id!,
            title: clean,
            done: false,
            rank,
            status: "todo",
            due: `${today}T18:00:00+05:30`,
            workDate: today,
            assigneeName: "You",
          },
        ]);
        setTitle("");
      } else setError(res.message);
    });
  }

  const views: { id: ViewMode; label: string; icon: typeof LayoutGrid }[] = [
    { id: "grid", label: "Grid", icon: LayoutGrid },
    { id: "board", label: "Board", icon: Columns3 },
    { id: "schedule", label: "Schedule", icon: CalendarDays },
    { id: "charts", label: "Charts", icon: BarChart3 },
    { id: "matrix", label: "Matrix", icon: Columns3 },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
          state === "none"
            ? "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
            : state === "in"
              ? "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10"
              : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60"
        }`}
      >
        <div className="flex items-center gap-2">
          {state === "none" ? (
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden />
          )}
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {state === "none" ? "Not checked in" : state === "in" ? `Checked in ${checkedInAt}` : `Checked out`}
            </p>
            <p className="text-[11px] text-slate-500">
              {dateLabel} · {doneCount}/{total} done · history included
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {state === "none" ? (
            <Link href="/staff/dashboard" className={primaryBtn}>
              Go to check-in
            </Link>
          ) : (
            <>
              <Link href="/staff/dashboard" className={ghostBtn}>
                Dashboard
              </Link>
              <Link href={REPORT_HREF} className={primaryBtn}>
                <FileText className="h-3.5 w-3.5" aria-hidden />
                End of day
              </Link>
            </>
          )}
        </div>
      </div>

      {loadFailed ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Some tasks could not be loaded.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {[
          ["Total", total],
          ["Done", doneCount],
          ["Pending", pendingValue],
          ["In progress", inProgressValue],
          ["Blocked", blockedValue],
          ["Open", openCount],
        ].map(([label, value]) => (
          <div key={String(label)} className={`${card} py-2 text-center`}>
            <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
            <p className="text-[10px] font-medium text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">Task planner</h1>
            <p className="text-[11px] text-slate-500">
              {students} students · {visaActive} visa files · {filtered.length} shown
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {views.map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setView(v.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                    view === v.id
                      ? "bg-sky-600 text-white"
                      : "border border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden />
                  {v.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Progress</label>
            <select
              className={input}
              value={progress}
              onChange={(e) => setProgress(e.target.value as ProgressFilter)}
            >
              <option value="all">All</option>
              <option value="past">Past (Completed)</option>
              <option value="current">Current (In progress)</option>
              <option value="upcoming">Upcoming (Not started)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Due from</label>
            <input type="date" className={input} value={dueFrom} onChange={(e) => setDueFrom(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Due to</label>
            <input type="date" className={input} value={dueTo} onChange={(e) => setDueTo(e.target.value)} />
          </div>
          <button type="button" className={ghostBtn} onClick={markAll} disabled={!filtered.some((t) => !t.done)}>
            Mark visible done
          </button>
        </div>

        {/* GRID */}
        {view === "grid" ? (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500 dark:border-slate-700">
                <tr>
                  <th className="px-2 py-2">Task</th>
                  <th className="px-2 py-2">Progress</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Due</th>
                  <th className="px-2 py-2">Assignee</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-2 py-6 text-center text-slate-500">
                      No tasks match these filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((t) => {
                    const bucket = progressBucket(t, today);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-2 py-2">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="accent-emerald-600"
                              checked={t.done}
                              onChange={(e) => toggle(t.id, e.target.checked)}
                            />
                            <span className={t.done ? "text-slate-400 line-through" : "text-slate-900 dark:text-slate-100"}>
                              {t.title}
                            </span>
                          </label>
                        </td>
                        <td className="px-2 py-2 capitalize text-slate-600 dark:text-slate-300">{bucket}</td>
                        <td className="px-2 py-2 text-slate-600 dark:text-slate-300">{statusLabel(t)}</td>
                        <td className="px-2 py-2 tabular-nums text-slate-600 dark:text-slate-300">
                          {dayKey(t.due ?? t.workDate, today) ?? "—"}
                        </td>
                        <td className="px-2 py-2 text-slate-600 dark:text-slate-300">{t.assigneeName ?? "You"}</td>
                        <td className="px-2 py-2">
                          <button type="button" onClick={() => remove(t.id)} className="text-slate-400 hover:text-rose-600">
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : null}

        {/* BOARD — group by assignee */}
        {view === "board" ? (
          <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {byAssignee.map(([name, list]) => (
              <div key={name} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-700 dark:bg-slate-950/40">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{name}</p>
                  <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">{list.length}</span>
                </div>
                <ul className="max-h-64 space-y-1 overflow-y-auto">
                  {list.map((t) => (
                    <li key={t.id} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-emerald-600"
                          checked={t.done}
                          onChange={(e) => toggle(t.id, e.target.checked)}
                        />
                        <span className={`min-w-0 flex-1 text-xs ${t.done ? "text-slate-400 line-through" : ""}`}>
                          {t.title}
                          <span className="mt-0.5 block text-[10px] text-slate-500">
                            {statusLabel(t)} · {dayKey(t.due ?? t.workDate, today) ?? "no due"}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {byAssignee.length === 0 ? (
              <p className="col-span-full py-6 text-center text-sm text-slate-500">No tasks for board view.</p>
            ) : null}
          </div>
        ) : null}

        {/* SCHEDULE */}
        {view === "schedule" ? (
          <div className="mt-3 space-y-2">
            {byDate.map(([date, list]) => {
              const tone =
                date === "No date"
                  ? "border-slate-200"
                  : date < today
                    ? "border-rose-200 bg-rose-50/40 dark:border-rose-500/30 dark:bg-rose-500/5"
                    : date === today
                      ? "border-sky-200 bg-sky-50/40 dark:border-sky-500/30 dark:bg-sky-500/5"
                      : "border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-500/5";
              const tag = date === "No date" ? "Undated" : date < today ? "Past" : date === today ? "Today" : "Upcoming";
              return (
                <div key={date} className={`rounded-lg border p-2.5 ${tone}`}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{date}</p>
                    <span className="text-[10px] font-semibold uppercase text-slate-500">
                      {tag} · {list.length}
                    </span>
                  </div>
                  <ul className="space-y-1">
                    {list.map((t) => (
                      <li key={t.id} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="accent-emerald-600"
                          checked={t.done}
                          onChange={(e) => toggle(t.id, e.target.checked)}
                        />
                        <span className={t.done ? "text-slate-400 line-through" : "text-slate-800 dark:text-slate-100"}>
                          {t.title}
                        </span>
                        <span className="ml-auto text-[10px] text-slate-500">{statusLabel(t)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {byDate.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">No scheduled tasks.</p> : null}
          </div>
        ) : null}

        {/* CHARTS */}
        {view === "charts" ? (
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Status summary</h2>
              <p className="mb-3 text-[11px] text-slate-500">Manager-style overview of filtered history</p>
              <div className="space-y-2.5">
                <Bar label="Completed (past)" value={chartStatus.completed} max={chartStatus.max} color="bg-emerald-500" />
                <Bar label="In progress (current)" value={chartStatus.inProg} max={chartStatus.max} color="bg-sky-500" />
                <Bar label="Not started (upcoming)" value={chartStatus.notStarted} max={chartStatus.max} color="bg-amber-500" />
                <Bar label="Blocked" value={chartStatus.blocked} max={chartStatus.max} color="bg-rose-500" />
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Staff-wise summary</h2>
              <p className="mb-3 text-[11px] text-slate-500">Grouped by assignee</p>
              <div className="space-y-2.5">
                {chartStaff.length === 0 ? (
                  <p className="text-sm text-slate-500">No data.</p>
                ) : (
                  chartStaff.map((row) => (
                    <Bar
                      key={row.name}
                      label={`${row.name} (${row.done}/${row.total})`}
                      value={row.done}
                      max={Math.max(row.total, 1)}
                      color="bg-violet-500"
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}

        {/* MATRIX */}
        {view === "matrix" ? (
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {MATRIX.map((cell) => {
              const items = filtered.filter((t) => t.rank === cell.rank);
              return (
                <div key={cell.rank} className={`min-h-[120px] rounded-lg border p-2.5 ${cell.cell}`}>
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{cell.title}</p>
                      <p className="text-[10px] text-slate-600 dark:text-slate-300">{cell.hint}</p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${cell.badge}`}>{items.length}</span>
                  </div>
                  <ul className="max-h-44 space-y-1 overflow-y-auto">
                    {items.map((t) => (
                      <li key={t.id} className="flex items-start gap-2 rounded-md bg-white/80 px-2 py-1.5 dark:bg-slate-950/50">
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-emerald-600"
                          checked={t.done}
                          onChange={(e) => toggle(t.id, e.target.checked)}
                        />
                        <span className={`text-xs ${t.done ? "text-slate-400 line-through" : ""}`}>{t.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
          <input
            className={`${input} min-w-0 flex-1 basis-48`}
            placeholder="Add a task"
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
          />
          <select className={input} value={rank} onChange={(e) => setRank(Number(e.target.value) as Rank)}>
            {MATRIX.map((m) => (
              <option key={m.rank} value={m.rank}>
                {m.title}
              </option>
            ))}
          </select>
          <button type="button" className={primaryBtn} onClick={add} disabled={pending || !title.trim()}>
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Add
          </button>
        </div>
      </section>
    </div>
  );
}
