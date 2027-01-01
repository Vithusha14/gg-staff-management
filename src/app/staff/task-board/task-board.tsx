"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { TaskCardDialog } from "@/components/tasks/task-card-dialog";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Columns3,
  FileText,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  addColumnTaskAction,
  addTaskAction,
  deleteTaskAction,
  markAllDoneAction,
  moveBoardTaskAction,
  setTaskDoneAction,
  updateBoardTaskAction,
} from "./actions";
import type { StaffDirectoryPerson, TaskCardPayload } from "./card-actions";
import { fetchTaskCard } from "@/lib/tasks/fetch-card";

export type Rank = 1 | 2 | 3 | 4;
export type BoardStatus = "todo" | "in_progress" | "blocked" | "completed";
export type BoardTask = {
  id: string;
  title: string;
  done: boolean;
  rank: Rank;
  status?: string;
  description?: string | null;
  category?: string | null;
  due?: string | null;
  workDate?: string | null;
  assigneeId?: string | null;
  assigneeName?: string | null;
  createdAt?: string | null;
};

const KANBAN: { id: BoardStatus; title: string }[] = [
  { id: "todo", title: "To Do" },
  { id: "in_progress", title: "In Progress" },
  { id: "blocked", title: "Review / Blocked" },
  { id: "completed", title: "Completed" },
];

function columnOf(task: BoardTask): BoardStatus {
  if (task.done || ["completed", "done", "complete", "closed"].includes(String(task.status ?? "").toLowerCase())) {
    return "completed";
  }
  if (task.status === "in_progress") return "in_progress";
  if (task.status === "blocked") return "blocked";
  return "todo";
}

function colomboDateTimeParts(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

/** Current Asia/Colombo wall time for `datetime-local` inputs. */
function nowLocalDateTimeValue() {
  const p = colomboDateTimeParts();
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Parse datetime-local as Asia/Colombo (not browser TZ). */
function fromLocalDateTimeValue(local: string) {
  const cleaned = local.trim();
  if (!cleaned) return null;
  const withSeconds = /T\d{2}:\d{2}:\d{2}/.test(cleaned) ? cleaned : `${cleaned}:00`;
  const d = new Date(`${withSeconds}+05:30`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function formatDue(iso: string | null | undefined) {
  if (!iso) return null;
  try {
    // Date-only values (YYYY-MM-DD) show calendar day without inventing a wrong clock time.
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      return new Date(`${iso}T12:00:00+05:30`).toLocaleDateString("en-LK", {
        timeZone: "Asia/Colombo",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    }
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return null;
  }
}

type Props = {
  tasks: BoardTask[];
  mentionedTaskIds?: string[];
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
  /** Portal home for check-in shortcuts (staff or HR). */
  dashboardHref?: string;
  /** End-of-day report path (staff or HR). */
  reportHref?: string;
  currentUserId: string;
  currentUserName: string;
  directory?: StaffDirectoryPerson[];
  openTaskId?: string | null;
};

type ViewMode = "grid" | "board" | "schedule" | "charts" | "matrix";
type ProgressFilter = "all" | "past" | "current" | "upcoming";

const MATRIX: { rank: Rank; title: string; hint: string; cell: string; badge: string }[] = [
  { rank: 1, title: "Must do", hint: "Critical", cell: "border-emerald-300 bg-emerald-50/80 dark:border-emerald-500/40 dark:bg-emerald-500/10", badge: "bg-emerald-600 text-white" },
  { rank: 2, title: "Should do", hint: "High", cell: "border-amber-300 bg-amber-50/80 dark:border-amber-500/40 dark:bg-amber-500/10", badge: "bg-amber-500 text-white" },
  { rank: 3, title: "Nice to have", hint: "Medium", cell: "border-sky-300 bg-sky-50/70 dark:border-sky-500/40 dark:bg-sky-500/10", badge: "bg-sky-600 text-white" },
  { rank: 4, title: "Later", hint: "Low", cell: "border-rose-300 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-500/10", badge: "bg-rose-500 text-white" },
];

const card =
  "rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-sm";
const input =
  "rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]";
const primaryBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60";
const ghostBtn =
  "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50";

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

function Bar({
  label,
  value,
  max,
  color,
  tall,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  tall?: boolean;
}) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        <span className="tabular-nums text-[var(--text-muted)]">
          {value} · {pct}%
        </span>
      </div>
      <div className={`overflow-hidden rounded-full bg-[var(--bg-elevated)] ${tall ? "h-3.5" : "h-2.5"}`}>
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function Donut({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  return (
    <div className="relative mx-auto flex size-36 items-center justify-center">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--border)" strokeWidth="10" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">{pct}%</span>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Done</span>
      </div>
    </div>
  );
}

export function TaskBoard({
  tasks: initialTasks,
  mentionedTaskIds = [],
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
  dashboardHref = "/staff/dashboard",
  reportHref = "/staff/end-of-day-report",
  currentUserId,
  currentUserName,
  directory = [],
  openTaskId = null,
}: Props) {
  void _attendanceId;
  const router = useRouter();
  const pathname = usePathname();
  const linkedTask = openTaskId ? initialTasks.find((task) => task.id === openTaskId) ?? null : null;
  const [highlightId, setHighlightId] = useState(openTaskId);
  const mentionedIds = useMemo(() => new Set(mentionedTaskIds), [mentionedTaskIds]);
  if (openTaskId && openTaskId !== highlightId) setHighlightId(openTaskId);
  const [tasks, setTasks] = useState(initialTasks);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [rank, setRank] = useState<Rank>(2);
  const [view, setView] = useState<ViewMode>("board");
  const [progress, setProgress] = useState<ProgressFilter>("all");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");
  const [editing, setEditing] = useState<BoardTask | null>(linkedTask);
  const [editForm, setEditForm] = useState({
    title: linkedTask?.title ?? "",
    description: linkedTask?.description ?? "",
    status: linkedTask ? columnOf(linkedTask) : ("todo" as BoardStatus),
    dueAt: linkedTask ? nowLocalDateTimeValue() : "",
  });
  const [columnDraft, setColumnDraft] = useState<Partial<Record<BoardStatus, string>>>({});
  const [dragOverCol, setDragOverCol] = useState<BoardStatus | null>(null);
  const [cardPayload, setCardPayload] = useState<TaskCardPayload | null>(null);
  const cardCache = useRef(new Map<string, TaskCardPayload>());

  const [taskSource, setTaskSource] = useState(initialTasks);
  if (initialTasks !== taskSource) {
    setTaskSource(initialTasks);
    if (!editing) setTasks(initialTasks);
  }

  useEffect(() => {
    if (editing) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 45000);
    return () => window.clearInterval(timer);
  }, [router, editing]);

  useEffect(() => {
    if (!highlightId) return;
    const card = document.querySelector(`[data-task-id="${highlightId}"]`);
    card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [highlightId, view]);

  function prefetchCard(taskId: string) {
    if (cardCache.current.has(taskId)) return;
    void fetchTaskCard(taskId)
      .then((payload) => {
        cardCache.current.set(taskId, payload);
      })
      .catch(() => undefined);
  }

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

  const byKanban = useMemo(() => {
    const map: Record<BoardStatus, BoardTask[]> = {
      todo: [],
      in_progress: [],
      blocked: [],
      completed: [],
    };
    for (const t of filtered) map[columnOf(t)].push(t);
    return map;
  }, [filtered]);

  function closeEdit() {
    setEditing(null);
    if (openTaskId) router.replace(pathname, { scroll: false });
  }

  function openEdit(task: BoardTask) {
    setEditing(task);
    setCardPayload(cardCache.current.get(task.id) ?? null);
    setEditForm({
      title: task.title,
      description: task.description ?? "",
      status: columnOf(task),
      // Auto-select current Asia/Colombo date & time when the editor opens.
      dueAt: nowLocalDateTimeValue(),
    });
    setError(null);
    void fetchTaskCard(task.id)
      .then((payload) => {
        cardCache.current.set(task.id, payload);
        setCardPayload(payload);
      })
      .catch(() => setError("This card could not be loaded."));
  }

  function saveEdit() {
    if (!editing) return;
    const titleClean = editForm.title.trim();
    if (!titleClean) {
      setError("Task title is required.");
      return;
    }
    setError(null);
    const dueIso = editForm.dueAt ? fromLocalDateTimeValue(editForm.dueAt) : null;
    if (editForm.dueAt && !dueIso) {
      setError("Invalid date/time.");
      return;
    }
    const snapshot = tasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === editing.id
          ? {
              ...t,
              title: titleClean,
              description: editForm.description.trim() || null,
              status: editForm.status,
              done: editForm.status === "completed",
              due: dueIso,
            }
          : t,
      ),
    );
    closeEdit();
    startTransition(async () => {
      const res = await updateBoardTaskAction({
        id: editing.id,
        title: titleClean,
        description: editForm.description,
        status: editForm.status,
        dueAt: dueIso,
      });
      if (!res.ok) {
        setTasks(snapshot);
        setError(res.message);
      }
    });
  }

  function moveToColumn(taskId: string, status: BoardStatus) {
    const current = tasks.find((t) => t.id === taskId);
    if (!current || columnOf(current) === status) return;
    const snapshot = tasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, status, done: status === "completed" }
          : t,
      ),
    );
    startTransition(async () => {
      const res = await moveBoardTaskAction(taskId, status);
      if (!res.ok) {
        setTasks(snapshot);
        setError(res.message);
      }
    });
  }

  function addInColumn(status: BoardStatus) {
    const clean = (columnDraft[status] ?? "").trim();
    if (!clean) return;
    setError(null);
    startTransition(async () => {
      const res = await addColumnTaskAction({ title: clean, status });
      if (res.ok && res.id) {
        setTasks((prev) => [
          ...prev,
          {
            id: res.id!,
            title: clean,
            done: status === "completed",
            rank: 3,
            status,
            due: new Date().toISOString(),
            workDate: today,
            createdAt: new Date().toISOString(),
            assigneeName: "You",
          },
        ]);
        setColumnDraft((d) => ({ ...d, [status]: "" }));
      } else setError(res.message);
    });
  }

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
    return {
      completed,
      inProg,
      notStarted,
      blocked,
      total: filtered.length,
      max: Math.max(completed, inProg, notStarted, blocked, 1),
    };
  }, [filtered]);

  const chartPriority = useMemo(() => {
    const buckets = [
      { key: 1, label: "Urgent", color: "bg-rose-500" },
      { key: 2, label: "High", color: "bg-amber-500" },
      { key: 3, label: "Normal", color: "bg-sky-500" },
      { key: 4, label: "Low", color: "bg-emerald-500" },
    ] as const;
    return buckets.map((b) => ({
      ...b,
      value: filtered.filter((t) => t.rank === b.key).length,
    }));
  }, [filtered]);

  const chartCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of filtered) {
      const key = (t.category || "uncategorized").replace(/_/g, " ");
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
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
            due: new Date().toISOString(),
            workDate: today,
            createdAt: new Date().toISOString(),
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
    <div className="w-full space-y-3">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
          state === "none"
            ? "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
            : state === "in"
              ? "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10"
              : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {state === "none" ? (
            <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-hidden />
          ) : (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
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
            <Link href={dashboardHref} className={primaryBtn}>
              Go to check-in
            </Link>
          ) : (
            <>
              <Link href={dashboardHref} className={ghostBtn}>
                Dashboard
              </Link>
              <Link href={reportHref} className={primaryBtn}>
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
      {mentionedIds.size > 0 ? (
        <p className="inline-flex items-center gap-2 rounded-full border border-emerald-400/50 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
          <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
          Mentioned tasks are highlighted
        </p>
      ) : null}
      {highlightId && !tasks.some((task) => task.id === highlightId) ? (
        <p role="alert" className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]">
          That mentioned task is not on your board.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Total", total],
          ["Done", doneCount],
          ["Pending", pendingValue],
          ["In progress", inProgressValue],
          ["Blocked", blockedValue],
          ["Open", openCount],
        ].map(([label, value]) => (
          <div key={String(label)} className={`${card} min-w-0 py-2 text-center`}>
            <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
            <p className="truncate text-[10px] font-medium text-slate-500">{label}</p>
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
                      <tr
                        key={t.id}
                        data-task-id={t.id}
                        className={
                          highlightId === t.id
                            ? "bg-[color-mix(in_srgb,var(--success)_16%,var(--bg-card))]"
                            : mentionedIds.has(t.id)
                              ? "bg-emerald-50/80 hover:bg-emerald-100/80 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/15"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        }
                      >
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
                          {dayKey(t.due ?? t.workDate, today) ?? "-"}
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

        {/* BOARD - 4 equal columns, no horizontal scroll */}
        {view === "board" ? (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {KANBAN.map((col) => {
              const list = byKanban[col.id];
              return (
                <div
                  key={col.id}
                  className={`flex min-w-0 flex-col rounded-xl border bg-[var(--bg-elevated)] p-2 ${
                    dragOverCol === col.id
                      ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                      : "border-[var(--border)]"
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverCol(col.id);
                  }}
                  onDragLeave={() => setDragOverCol((c) => (c === col.id ? null : c))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverCol(null);
                    const id = e.dataTransfer.getData("text/task-id");
                    if (id) moveToColumn(id, col.id);
                  }}
                >
                  <div className="mb-2 flex items-center justify-between px-1">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{col.title}</p>
                    <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">
                      {list.length}
                    </span>
                  </div>
                  <ul className="max-h-[min(60vh,28rem)] space-y-2 overflow-y-auto px-0.5">
                    {list.map((t) => (
                      <li
                        key={t.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/task-id", t.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        data-task-id={t.id}
                        className={`cursor-grab rounded-lg border p-2.5 active:cursor-grabbing ${
                          highlightId === t.id
                            ? "border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_16%,var(--bg-surface))] ring-2 ring-[var(--success)]"
                            : mentionedIds.has(t.id)
                              ? "border-emerald-400/70 bg-emerald-50/80 dark:border-emerald-500/40 dark:bg-emerald-500/10"
                              : "border-[var(--border)] bg-[var(--bg-surface)]"
                        }`}
                        onMouseEnter={() => prefetchCard(t.id)}
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            className="min-w-0 flex-1 text-left"
                            onClick={() => openEdit(t)}
                          >
                            <p
                              className={`text-sm font-medium text-[var(--text-primary)] ${
                                t.done ? "line-through opacity-60" : ""
                              }`}
                            >
                              {t.title}
                            </p>
                            {t.description ? (
                              <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                                {t.description}
                              </p>
                            ) : null}
                            <p className="mt-1.5 text-[10px] font-medium text-sky-700">
                              {formatDue(t.due) ??
                                (t.createdAt
                                  ? `Created ${formatDue(t.createdAt)}`
                                  : "No date/time")}
                            </p>
                          </button>
                          <button
                            type="button"
                            title="Edit"
                            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                            onClick={() => openEdit(t)}
                          >
                            <Pencil className="size-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex gap-1.5">
                    <input
                      className={`${input} min-w-0 flex-1 !py-1.5 text-xs`}
                      placeholder="Add a card"
                      value={columnDraft[col.id] ?? ""}
                      onChange={(e) =>
                        setColumnDraft((d) => ({ ...d, [col.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") addInColumn(col.id);
                      }}
                    />
                    <button
                      type="button"
                      className={primaryBtn}
                      disabled={pending || !(columnDraft[col.id] ?? "").trim()}
                      onClick={() => addInColumn(col.id)}
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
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
                      <li
                        key={t.id}
                        data-task-id={t.id}
                        className={`flex items-center gap-2 rounded-md px-1 text-xs ${
                          highlightId === t.id
                            ? "bg-[color-mix(in_srgb,var(--success)_16%,transparent)] ring-1 ring-[var(--success)]"
                            : mentionedIds.has(t.id)
                              ? "bg-emerald-50/80 ring-1 ring-emerald-400/60 dark:bg-emerald-500/10 dark:ring-emerald-500/40"
                              : ""
                        }`}
                      >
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
          <div className="mt-3 space-y-3">
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { label: "Total tasks", value: chartStatus.total, tone: "bg-sky-500/15 text-sky-300" },
                { label: "Completed", value: chartStatus.completed, tone: "bg-emerald-500/15 text-emerald-300" },
                { label: "In progress", value: chartStatus.inProg, tone: "bg-amber-500/15 text-amber-300" },
                { label: "Blocked", value: chartStatus.blocked, tone: "bg-rose-500/15 text-rose-300" },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {kpi.label}
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${kpi.tone.split(" ")[1]}`}>{kpi.value}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-3 lg:grid-cols-[0.9fr_1.1fr_1fr]">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">Completion rate</h2>
                <p className="mb-2 text-[11px] text-[var(--text-muted)]">Filtered board snapshot</p>
                <Donut done={chartStatus.completed} total={chartStatus.total} />
                <p className="mt-2 text-center text-xs text-[var(--text-secondary)]">
                  {chartStatus.completed} of {chartStatus.total} finished
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">Status mix</h2>
                <p className="mb-3 text-[11px] text-[var(--text-muted)]">Column distribution</p>
                <div className="space-y-3">
                  <Bar label="Completed" value={chartStatus.completed} max={chartStatus.max} color="bg-emerald-500" tall />
                  <Bar label="In progress" value={chartStatus.inProg} max={chartStatus.max} color="bg-sky-500" tall />
                  <Bar label="To do" value={chartStatus.notStarted} max={chartStatus.max} color="bg-amber-500" tall />
                  <Bar label="Blocked" value={chartStatus.blocked} max={chartStatus.max} color="bg-rose-500" tall />
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">Priority breakdown</h2>
                <p className="mb-3 text-[11px] text-[var(--text-muted)]">Eisenhower ranks</p>
                <div className="space-y-3">
                  {chartPriority.map((row) => (
                    <Bar
                      key={row.key}
                      label={row.label}
                      value={row.value}
                      max={Math.max(...chartPriority.map((r) => r.value), 1)}
                      color={row.color}
                      tall
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">By category</h2>
                <p className="mb-3 text-[11px] text-[var(--text-muted)]">Top categories on this filter</p>
                {chartCategory.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)]">No category data.</p>
                ) : (
                  <div className="space-y-2.5">
                    {chartCategory.map((row) => (
                      <Bar
                        key={row.name}
                        label={row.name}
                        value={row.value}
                        max={Math.max(...chartCategory.map((r) => r.value), 1)}
                        color="bg-[var(--accent)]"
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">Assignee progress</h2>
                <p className="mb-3 text-[11px] text-[var(--text-muted)]">Done vs assigned</p>
                <div className="space-y-2.5">
                  {chartStaff.length === 0 ? (
                    <p className="text-sm text-[var(--text-muted)]">No data.</p>
                  ) : (
                    chartStaff.map((row) => (
                      <Bar
                        key={row.name}
                        label={`${row.name} (${row.done}/${row.total})`}
                        value={row.done}
                        max={Math.max(row.total, 1)}
                        color="bg-violet-500"
                        tall
                      />
                    ))
                  )}
                </div>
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
                      <li
                        key={t.id}
                        data-task-id={t.id}
                        className={`flex items-start gap-2 rounded-md px-2 py-1.5 ${
                          highlightId === t.id
                            ? "bg-[color-mix(in_srgb,var(--success)_16%,var(--bg-card))] ring-1 ring-[var(--success)]"
                            : mentionedIds.has(t.id)
                              ? "bg-emerald-50/80 ring-1 ring-emerald-400/60 dark:bg-emerald-500/10 dark:ring-emerald-500/40"
                              : "bg-white/80 dark:bg-slate-950/50"
                        }`}
                      >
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

      {editing ? (
        <TaskCardDialog
          key={editing.id}
          task={editing}
          initialCard={cardPayload}
          directory={directory}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          title={editForm.title}
          description={editForm.description}
          status={editForm.status}
          dueAt={editForm.dueAt}
          pending={pending}
          onTitle={(value) => setEditForm((f) => ({ ...f, title: value }))}
          onDescription={(value) => setEditForm((f) => ({ ...f, description: value }))}
          onStatus={(value) => setEditForm((f) => ({ ...f, status: value }))}
          onDueAt={(value) => setEditForm((f) => ({ ...f, dueAt: value }))}
          onUseNow={() => setEditForm((f) => ({ ...f, dueAt: nowLocalDateTimeValue() }))}
          onClose={closeEdit}
          onCardSync={(payload) => {
            cardCache.current.set(editing.id, payload);
          }}
          onSave={saveEdit}
          onDelete={() => {
            const id = editing.id;
            closeEdit();
            remove(id);
          }}
        />
      ) : null}
    </div>
  );
}
