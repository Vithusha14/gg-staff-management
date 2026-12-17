"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckOutControl } from "@/components/attendance/attendance-controls";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  LogIn,
  MapPin,
  Plus,
  Upload,
} from "lucide-react";
import {
  buildTodoListAction,
  checkInOnlyAction,
  quickAddTaskAction,
  updateTaskStatusAction,
} from "./daily-actions";
import type { FocusArea } from "@/lib/staff-daily/types";
import {
  LATE_AFTER,
  MOOD_OPTIONS,
  TASK_PRIORITIES,
  TIMEZONE,
  WORK_MODES,
  isDoneStatus,
  moodLabelFromScore,
  type AttendanceRow,
  type StudentOption,
  type TaskRow,
} from "./daily-config";

type Tab = "checkin" | "tasks" | "report" | "history";

const card =
  "rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_88%,transparent)] p-3.5 shadow-sm backdrop-blur-sm";
const input =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60";
const inputLg =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60";
const label = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]";
const chipBase = "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors";
const chipOn = "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300";
const chipOff =
  "border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_70%,transparent)] text-[var(--text-primary)] hover:border-sky-400/50";
const primaryBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60";
const ghostBtn =
  "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_80%,transparent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-sky-400/50";

const fmtTime = (d: Date) =>
  d.toLocaleTimeString("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false });
const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    timeZone: TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const dayKey = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: TIMEZONE });

function getPosition(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 60000 },
    );
  });
}

function Ring({ pct }: { pct: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" role="img" aria-label={`${pct}% complete`}>
      <circle cx="24" cy="24" r={r} fill="none" strokeWidth="4" className="stroke-slate-200 dark:stroke-slate-700" />
      <circle
        cx="24"
        cy="24"
        r={r}
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (c * pct) / 100}
        transform="rotate(-90 24 24)"
        className="stroke-emerald-500"
      />
      <text x="24" y="27" textAnchor="middle" className="fill-slate-900 text-[10px] font-bold dark:fill-slate-100">
        {pct}%
      </text>
    </svg>
  );
}

export function DailyPlanner({
  students,
  tasks: initialTasks,
  attendance,
  staffName,
  historySlot,
  initialTab,
  focusAreas = [],
  showStudents = true,
}: {
  /** Position-specific, optional focus areas for the to-do builder. */
  focusAreas?: FocusArea[];
  /** Show the optional "Students" picker (lead-handling positions only). */
  showStudents?: boolean;
  students: StudentOption[];
  tasks: TaskRow[];
  attendance: AttendanceRow | null;
  staffName: string;
  historySlot?: ReactNode;
  initialTab?: Tab | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<Tab>("checkin");
  const [now, setNow] = useState<Date | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  const [workMode, setWorkMode] = useState("office");
  const [moodLabel, setMoodLabel] = useState("");
  const [focus, setFocus] = useState("");
  const [areas, setAreas] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [extraNames, setExtraNames] = useState<string[]>([]);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customPriority, setCustomPriority] = useState("normal");
  const [customNotes, setCustomNotes] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const [taskOverrides, setTaskOverrides] = useState<Record<string, TaskRow>>({});
  const tasks = initialTasks.map((task) => taskOverrides[task.id] ?? task);
  const [touched, setTouched] = useState<string[]>([]);
  const [newTitle, setNewTitle] = useState("");

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const tabInit = useRef(false);
  useEffect(() => {
    if (!tabInit.current) {
      tabInit.current = true;
      setTab(initialTab ?? (attendance?.has_details ? "tasks" : "checkin"));
    }
  }, [attendance, initialTab]);

  const currentTime = now ? fmtTime(now) : "--:--";
  const isLateNow = now ? fmtTime(now) > LATE_AFTER : false;
  const checkedIn = Boolean(attendance);
  const checkedOut = Boolean(attendance?.check_out_at);
  const reportSubmitted = ["submitted", "under_review", "reviewed"].includes(attendance?.eod_status ?? "");
  const sessionActive = checkedIn && !checkedOut;
  const todayStr = now ? dayKey(now) : null;

  const todayTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (touched.includes(t.id)) return true;
        const day = t.workDate ?? (t.due ? dayKey(t.due) : null);
        if (isDoneStatus(t.status)) return todayStr ? day === todayStr : false;
        return !todayStr || day === null || day <= todayStr;
      }),
    [tasks, touched, todayStr],
  );
  const todayDone = todayTasks.filter((t) => isDoneStatus(t.status));
  const todayOpen = todayTasks.filter((t) => !isDoneStatus(t.status));
  const pct = todayTasks.length ? Math.round((todayDone.length / todayTasks.length) * 100) : 0;
  // The builder stays available for the whole working day, so focus areas and custom tasks can be
  // added at any time. It goes away once the report is filed or the day is checked out.
  const showTodoBuilder = sessionActive && !reportSubmitted;

  const areaCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of focusAreas) {
      map[a.key] =
        a.stages.length === 0
          ? 1
          : students.filter((s) => s.stage && (a.stages as readonly string[]).includes(s.stage)).length;
    }
    return map;
  }, [students, focusAreas]);

  const estimatedTasks =
    areas.reduce((sum, k) => sum + Math.max(areaCounts[k] ?? 1, 1), 0) +
    studentIds.length +
    extraNames.length;

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  function addNames(raw: string[]) {
    const names = raw
      .map((n) => n.replace(/^["']|["']$/g, "").trim())
      .filter((n) => n && n.toLowerCase() !== "name" && n.length <= 80);
    setExtraNames((prev) => Array.from(new Set([...prev, ...names])).slice(0, 50));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    addNames(text.split(/\r?\n/).map((line) => line.split(",")[0]));
  }

  function handleCheckIn() {
    setError(null);
    setNotice(null);
    if (!moodLabel) return setError("Select how you are feeling today.");
    startTransition(async () => {
      const pos = await getPosition();
      const res = await checkInOnlyAction({
        workMode,
        moodLabel,
        focus,
        latitude: pos?.lat ?? null,
        longitude: pos?.lng ?? null,
      });
      if (res.ok) {
        setNotice(res.message);
        router.refresh();
      } else setError(res.message);
    });
  }

  function handleBuildTodo() {
    setError(null);
    setNotice(null);
    const customTitleClean = customTitle.trim();
    const nothingSelected =
      areas.length === 0 && studentIds.length === 0 && extraNames.length === 0 && !customTitleClean;
    startTransition(async () => {
      // Everything on the builder is optional: with nothing picked, go straight to the task board.
      if (nothingSelected) {
        router.push("/staff/task-board");
        return;
      }
      const res = await buildTodoListAction({
        focusAreas: areas,
        studentIds,
        extraNames,
        customTasks: customTitleClean
          ? [
              {
                title: customTitleClean,
                priority: customPriority,
                description: customNotes.trim() || undefined,
                category: "custom",
              },
            ]
          : [],
      });
      if (res.ok) {
        setNotice(res.message);
        router.push("/staff/task-board");
        router.refresh();
      } else setError(res.message);
    });
  }

  function setStatus(id: string, status: string) {
    const previous = tasks.find((task) => task.id === id);
    if (!previous) return;
    setTouched((t) => (t.includes(id) ? t : [...t, id]));
    setTaskOverrides((overrides) => ({ ...overrides, [id]: { ...previous, status } }));
    setError(null);
    startTransition(async () => {
      const res = await updateTaskStatusAction(id, status);
      if (!res.ok) {
        setTaskOverrides((overrides) => {
          const { [id]: _removed, ...remaining } = overrides;
          return remaining;
        });
        setError(res.message);
      } else {
        setTaskOverrides((overrides) => {
          const { [id]: _removed, ...remaining } = overrides;
          return remaining;
        });
        router.refresh();
      }
    });
  }

  function addTask() {
    setError(null);
    startTransition(async () => {
      const res = await quickAddTaskAction(newTitle);
      if (res.ok) {
        setNewTitle("");
        router.refresh();
      } else setError(res.message);
    });
  }

  const modeLabel =
    WORK_MODES.find((m) => m.value === attendance?.work_mode)?.label ?? (attendance?.work_mode || "Not recorded");
  const moodDisplay =
    attendance?.mood_label
      ? MOOD_OPTIONS.find((m) => m.value === attendance.mood_label)?.label ?? attendance.mood_label
      : moodLabelFromScore(attendance?.mood);

  const eveningLabel =
    attendance?.eod_status === "revision_requested"
      ? "Correction requested"
      : reportSubmitted
        ? attendance?.eod_status === "reviewed"
          ? "Reviewed"
          : attendance?.eod_status === "under_review"
            ? "Under review"
            : "Submitted"
        : "Pending";

  const tabs: { id: Tab; text: string }[] = [
    { id: "checkin", text: "Morning check-in" },
    { id: "tasks", text: `Task board (${todayOpen.length})` },
    { id: "report", text: "Evening report" },
    { id: "history", text: "Attendance history" },
  ];

  const focusPlaceholder = focusAreas.length
    ? `For example: ${focusAreas.slice(0, 2).map((a) => a.label.toLowerCase()).join(", ")}`
    : "What will you focus on today?";

  const urgentStudents = students.slice(0, Math.min(10, students.length));
  const otherStudents = students.slice(urgentStudents.length);

  return (
    <section aria-label="Attendance and daily plan" className="space-y-3">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
          checkedOut
            ? "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60"
            : checkedIn
              ? "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10"
              : isLateNow
                ? "border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10"
                : "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
        }`}
      >
        <div className="flex items-start gap-2">
          {checkedIn ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" aria-hidden />
          ) : (
            <AlertTriangle className={`mt-0.5 h-4 w-4 ${isLateNow ? "text-red-600" : "text-amber-600"}`} aria-hidden />
          )}
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {!checkedIn ? `Welcome back, ${staffName}` : null}
              {checkedOut
                ? "Checked out"
                : checkedIn
                  ? `Checked in at ${fmtTime(new Date(attendance!.check_in_at))}`
                  : ""}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {now ? fmtDate(now) : ""} · {currentTime}
              {!checkedIn ? " · Not checked in yet" : null}
              {checkedIn
                ? ` · ${modeLabel}${attendance!.is_late ? " · Late" : ""}${
                    checkedOut
                      ? ` · Out ${fmtTime(new Date(attendance!.check_out_at!))}`
                      : reportSubmitted
                        ? " · Report submitted"
                        : " · Report pending"
                  }`
                : isLateNow
                  ? ` · Late after ${LATE_AFTER}`
                  : ` · Check in before ${LATE_AFTER}`}
              {sessionActive ? ` · Tasks ${todayDone.length}/${todayTasks.length}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full border border-slate-300 px-3 py-1 text-slate-700 dark:border-slate-600 dark:text-slate-200">
            Morning: {checkedIn ? "Done" : "Pending"}
          </span>
          <span className="rounded-full border border-slate-300 px-3 py-1 text-slate-700 dark:border-slate-600 dark:text-slate-200">
            Evening: {eveningLabel}
          </span>
          {checkedIn ? (
            <span className="rounded-full border border-slate-300 px-3 py-1 text-slate-700 dark:border-slate-600 dark:text-slate-200">
              Check-out: {checkedOut ? "Done" : "Pending"}
            </span>
          ) : null}
          {/* Check-out only on the main Dashboard */}
          {sessionActive && attendance?.id ? (
            <CheckOutControl id={attendance.id} reportPending={!reportSubmitted} />
          ) : null}
        </div>
      </div>

      {attendance?.eod_status === "revision_requested" ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          HR/Admin requested a report correction.{" "}
          {attendance.eod_review_comment || "Open the End of Day Report to update and resubmit."}
        </p>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
        >
          {error}
        </p>
      ) : null}

      {!checkedIn && !checkedOut ? (
        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_88%,transparent)] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-sky-500/10 text-sky-500">
                <MapPin className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">Check in</h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Start your day. After checking in you can build your to-do list.
                </p>
              </div>
            </div>
            <p className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {currentTime}
            </p>
          </div>

          <div className="grid gap-5 px-5 py-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <div>
                <span className={label}>Location</span>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Work location">
                  {WORK_MODES.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      role="radio"
                      aria-checked={workMode === m.value}
                      onClick={() => setWorkMode(m.value)}
                      className={`${chipBase} ${workMode === m.value ? chipOn : chipOff}`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className={label}>Mood</span>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Mood">
                  {MOOD_OPTIONS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      role="radio"
                      aria-checked={moodLabel === m.value}
                      onClick={() => setMoodLabel(m.value)}
                      className={`${chipBase} ${moodLabel === m.value ? chipOn : chipOff}`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
              <label htmlFor="ci-focus" className={label}>
                Main focus today (optional)
              </label>
              <input
                id="ci-focus"
                className={inputLg}
                maxLength={200}
                placeholder={focusPlaceholder}
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
              />
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                Shown on your attendance record and in your end-of-day report.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg-elevated)]/60 px-5 py-3">
            <p className="text-xs text-[var(--text-muted)]">
              {isLateNow ? `Late after ${LATE_AFTER} - you will be marked late.` : `Check in before ${LATE_AFTER} to be on time.`}
            </p>
            <button className={`${primaryBtn} w-auto min-w-[14rem] px-6 py-2.5`} disabled={pending} onClick={handleCheckIn}>
              <LogIn className="h-4 w-4" aria-hidden />
              Check in
            </button>
          </div>
        </div>
      ) : null}
      {/* -------- After check-in: Build My To-do List -------- */}
      {showTodoBuilder ? (
        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_88%,transparent)] shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Build my to-do list</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Optional. Pick focus areas for your role, add a custom task, or go straight to your task board.
              </p>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                estimatedTasks === 0
                  ? "border-[var(--border)] text-[var(--text-muted)]"
                  : "border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300"
              }`}
            >
              {estimatedTasks === 0
                ? "Nothing selected"
                : `${areas.length} area${areas.length === 1 ? "" : "s"} · ~${estimatedTasks} tasks`}
            </span>
          </div>

          <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <div>
                <span className={label}>Focus areas (optional)</span>
                <div className="flex flex-wrap gap-2">
                  {focusAreas.map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      aria-pressed={areas.includes(a.key)}
                      onClick={() => toggle(areas, setAreas, a.key)}
                      className={`${chipBase} relative px-3 py-1.5 text-xs ${areas.includes(a.key) ? chipOn : chipOff}`}
                    >
                      {areas.includes(a.key) ? (
                        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rose-500" aria-hidden />
                      ) : null}
                      {a.label}
                      {a.stages.length ? ` (${areaCounts[a.key]})` : ""}
                    </button>
                  ))}
                </div>
              </div>

              {showStudents ? (
                <div>
                  <span className={label}>Students (optional)</span>
                  <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
                    {[...urgentStudents, ...otherStudents].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={studentIds.includes(s.id)}
                        onClick={() => toggle(studentIds, setStudentIds, s.id)}
                        className={`${chipBase} px-3 py-1.5 text-xs ${studentIds.includes(s.id) ? chipOn : chipOff}`}
                      >
                        {s.name}
                      </button>
                    ))}
                    {extraNames.map((n) => (
                      <span key={n} className={`${chipBase} px-3 py-1.5 text-xs ${chipOn}`}>
                        {n}
                      </span>
                    ))}
                    {!students.length && !extraNames.length ? (
                      <p className="text-xs text-[var(--text-muted)]">No assigned leads yet.</p>
                    ) : null}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button type="button" className={ghostBtn} onClick={() => fileRef.current?.click()}>
                      <Upload className="h-3 w-3" aria-hidden />
                      CSV
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".csv,text/csv,text/plain"
                      className="hidden"
                      onChange={(e) => onFile(e.target.files?.[0])}
                    />
                    <button type="button" className={ghostBtn} onClick={() => setPasteOpen((v) => !v)}>
                      <ClipboardPaste className="h-3 w-3" aria-hidden />
                      Paste
                    </button>
                  </div>
                  {pasteOpen ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        className={inputLg}
                        rows={2}
                        placeholder="One name per line"
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                      />
                      <button
                        type="button"
                        className={ghostBtn}
                        onClick={() => {
                          addNames(pasteText.split(/\r?\n|,/));
                          setPasteText("");
                          setPasteOpen(false);
                        }}
                      >
                        Add names
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="space-y-3 self-start rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
              <div>
                <span className={`${label} mb-0`}>Custom task</span>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Adds to your list and opens My Tasks.</p>
              </div>
              <input
                className={inputLg}
                placeholder="Task title"
                aria-label="Task title"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  className={inputLg}
                  value={customPriority}
                  onChange={(e) => setCustomPriority(e.target.value)}
                  aria-label="Priority"
                >
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <input
                  className={inputLg}
                  placeholder="Notes"
                  aria-label="Notes"
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                />
              </div>
              <button
                type="button"
                className={`${ghostBtn} w-full justify-center py-2`}
                disabled={pending}
                onClick={() => {
                  if (!customTitle.trim()) return setError("Enter a custom task title.");
                  // Same as Build My To-do List: saves selected focus areas + this task, then opens My Tasks.
                  handleBuildTodo();
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Add &amp; open My Tasks
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_55%,transparent)] px-5 py-3.5">
            <Link href="/staff/task-board" className="text-sm font-semibold text-[var(--accent)] hover:underline">
              Skip and open task board
            </Link>
            <button
              className={`${primaryBtn} min-w-[14rem] px-6 py-2.5`}
              disabled={pending}
              onClick={handleBuildTodo}
            >
              Build My To-do List
            </button>
          </div>
        </div>
      ) : null}

      {/* -------- Active day: progress + EOD CTA -------- */}
      {sessionActive && todayTasks.length > 0 && !reportSubmitted ? (
        <div className={card}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Today&apos;s tasks</h2>
              <p className="text-[11px] text-slate-500">
                {todayDone.length}/{todayTasks.length} done · tick as you finish
              </p>
            </div>
            <Ring pct={pct} />
          </div>
          <ul className="mt-2 max-h-48 divide-y divide-[var(--border)] overflow-y-auto rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_75%,transparent)]">
            {todayTasks.map((t) => {
              const done = isDoneStatus(t.status);
              return (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-sky-50/60 dark:hover:bg-sky-500/10">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 shrink-0 accent-emerald-600"
                      checked={done}
                      disabled={pending}
                      onChange={(e) => setStatus(t.id, e.target.checked ? "completed" : "todo")}
                    />
                    <span
                      className={`min-w-0 flex-1 text-xs ${done ? "text-[var(--text-muted)] line-through" : "text-[var(--text-primary)]"}`}
                    >
                      {t.title}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Link href="/staff/task-board" className={ghostBtn}>
              Prioritization matrix
            </Link>
            <Link href="/staff/end-of-day-report" className={primaryBtn}>
              <FileText className="h-3.5 w-3.5" aria-hidden />
              End of Day Report
            </Link>
          </div>
        </div>
      ) : null}

      {sessionActive && reportSubmitted ? (
        <div className={card}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Report submitted</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Your end-of-day report is with HR/Admin. Check out when you finish for the day.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/staff/end-of-day-report" className={ghostBtn}>
              View report
            </Link>
            <Link href="/staff/follow-ups?view=reports" className={ghostBtn}>
              Report history
            </Link>
          </div>
        </div>
      ) : null}

      {/* Tabs */}
      <div
        ref={tabsRef}
        role="tablist"
        className="flex scroll-mt-20 gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              if (t.id === "report") {
                router.push("/staff/end-of-day-report");
                return;
              }
              if (t.id === "tasks") {
                router.push("/staff/task-board");
                return;
              }
              setTab(t.id);
            }}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold ${
              tab === t.id
                ? "border-sky-500 text-sky-600 dark:text-sky-300"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {t.text}
          </button>
        ))}
      </div>

      {tab === "checkin" && checkedIn && showTodoBuilder === false ? (
        <div className={card}>
          <dl className="grid gap-2 text-sm sm:grid-cols-4">
            {[
              ["Checked in", fmtTime(new Date(attendance!.check_in_at))],
              ["Location", modeLabel],
              ["Mood", moodDisplay],
              ["Focus", attendance!.focus || "-"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className={label}>{k}</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {tab === "tasks" ? (
        <div className={card}>
          <div className="flex flex-wrap gap-1.5">
            <input
              className={`${input} min-w-0 flex-1`}
              placeholder="Quick add a task"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <button className={primaryBtn} disabled={pending || !newTitle.trim()} onClick={addTask}>
              Add
            </button>
            <Link href="/staff/task-board" className={ghostBtn}>
              Open matrix
            </Link>
          </div>
        </div>
      ) : null}

      {tab === "history" ? <div className="space-y-3">{historySlot}</div> : null}
    </section>
  );
}
