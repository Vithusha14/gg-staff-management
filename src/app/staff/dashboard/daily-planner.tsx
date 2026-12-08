"use client";

// src/app/staff/dashboard/daily-planner.tsx

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckOutControl } from "@/components/attendance/attendance-controls";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  FileText,
  LogIn,
  MapPin,
  Plus,
  Upload,
} from "lucide-react";
import {
  checkInAction,
  quickAddTaskAction,
  submitEveningReportAction,
  updateTaskStatusAction,
} from "./daily-actions";
import {
  DECLARATIONS,
  FOCUS_AREAS,
  LATE_AFTER,
  TASK_STATUSES,
  TIMEZONE,
  WORK_MODES,
  isDoneStatus,
  type AttendanceRow,
  type StudentOption,
  type TaskRow,
} from "./daily-config";

type Tab = "checkin" | "tasks" | "report" | "history";

const card =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60 sm:p-6";
const input =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400";
const chipBase = "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors";
const chipOn = "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300";
const chipOff =
  "border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800";
const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60";
const ghostBtn =
  "inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

const fmtTime = (d: Date) =>
  d.toLocaleTimeString("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false });
const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { timeZone: TIMEZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dayKey = (d: Date | string) =>
  new Date(d).toLocaleDateString("en-CA", { timeZone: TIMEZONE });

const MOODS = ["Poor", "Low", "Okay", "Good", "Great"];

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
        className="stroke-emerald-500"
      />
      <text x="36" y="41" textAnchor="middle" className="fill-slate-900 text-[13px] font-bold dark:fill-slate-100">
        {pct}%
      </text>
    </svg>
  );
}

export function DailyPlanner({
  students,
  tasks: initialTasks,
  attendance,
  historySlot,
  initialTab,
}: {
  students: StudentOption[];
  tasks: TaskRow[];
  attendance: AttendanceRow | null;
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

  // check-in form
  const [workMode, setWorkMode] = useState("office");
  const [mood, setMood] = useState(0);
  const [focus, setFocus] = useState("");
  const [areas, setAreas] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [extraNames, setExtraNames] = useState<string[]>([]);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // tasks
  const [taskOverrides, setTaskOverrides] = useState<Record<string, TaskRow>>({});
  const tasks = initialTasks.map((task) => taskOverrides[task.id] ?? task);
  const [touched, setTouched] = useState<string[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [showDone, setShowDone] = useState(false);

  // evening report (null = not edited yet, use the auto-filled value)
  const [repCompleted, setRepCompleted] = useState<string | null>(attendance?.eod_summary ?? null);
  const [repIncomplete, setRepIncomplete] = useState<string | null>(attendance?.eod_incomplete ?? null);
  const [repReason, setRepReason] = useState(attendance?.eod_incomplete_reason ?? "");
  const [repPct, setRepPct] = useState<number | null>(attendance?.eod_completion ?? null);
  const [leadsContacted, setLeadsContacted] = useState(String(attendance?.eod_leads_contacted ?? 0));
  const [registrations, setRegistrations] = useState(String(attendance?.eod_registrations ?? 0));
  const [offers, setOffers] = useState(String(attendance?.eod_offers ?? 0));
  const [escalations, setEscalations] = useState(attendance?.eod_blockers ?? "");
  const [tomorrow, setTomorrow] = useState(attendance?.eod_tomorrow ?? "");
  const [declaration, setDeclaration] = useState(attendance?.eod_declaration ?? "");

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Open on the right tab once we know whether the person has checked in.
  const tabInit = useRef(false);
  useEffect(() => {
    if (!tabInit.current) {
      tabInit.current = true;
      setTab(initialTab ?? (attendance?.has_details ? "tasks" : "checkin"));
    }
  }, [attendance, initialTab]);

  const currentTime = now ? fmtTime(now) : "--:--";
  const isLateNow = now ? fmtTime(now) > LATE_AFTER : false;

  // Attendance state comes from the database row only (attendance table).
  const checkedIn = Boolean(attendance);
  const checkedOut = Boolean(attendance?.check_out_at);
  // Report status is separate: submitting a report never closes the attendance session.
  const reportSubmitted = ["submitted", "under_review", "reviewed"].includes(attendance?.eod_status ?? "");
  const sessionActive = checkedIn && !checkedOut;
  const todayStr = now ? dayKey(now) : null;

  // ----- Today's tasks: open tasks due today/overdue/undated + tasks done today
  const todayTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (touched.includes(t.id)) return true;
        const day = t.due ? dayKey(t.due) : null;
        if (isDoneStatus(t.status)) return todayStr ? day === todayStr : false;
        return !todayStr || day === null || day <= todayStr;
      }),
    [tasks, touched, todayStr],
  );
  const todayDone = todayTasks.filter((t) => isDoneStatus(t.status));
  const todayOpen = todayTasks.filter((t) => !isDoneStatus(t.status));
  const pct = todayTasks.length ? Math.round((todayDone.length / todayTasks.length) * 100) : 0;

  const openTasks = tasks.filter((t) => !isDoneStatus(t.status));
  const doneTasks = tasks.filter((t) => isDoneStatus(t.status));
  const visibleTasks = showDone ? doneTasks : openTasks;

  const autoCompleted = todayDone.map((t) => `- ${t.title}`).join("\n");
  const autoIncomplete = todayOpen.map((t) => `- ${t.title}`).join("\n");
  const completedText = repCompleted ?? autoCompleted;
  const incompleteText = repIncomplete ?? autoIncomplete;
  const selfPct = repPct ?? pct;

  const areaCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of FOCUS_AREAS) {
      map[a.key] =
        a.stages.length === 0
          ? 1
          : students.filter((s) => s.stage && (a.stages as readonly string[]).includes(s.stage)).length;
    }
    return map;
  }, [students]);

  const estimatedTasks =
    areas.reduce((sum, k) => sum + Math.max(areaCounts[k] ?? 1, 1), 0) + studentIds.length + extraNames.length;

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
    if (!mood) return setError("Select how you are feeling today.");
    startTransition(async () => {
      const pos = await getPosition();
      const res = await checkInAction({
        workMode,
        mood,
        focus,
        latitude: pos?.lat ?? null,
        longitude: pos?.lng ?? null,
        focusAreas: areas,
        studentIds,
        extraNames,
      });
      if (res.ok) {
        setNotice(res.message);
        router.push("/staff/task-board");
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

  function goToReport() {
    setTab("report");
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function submitReport() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await submitEveningReportAction({
        summary: completedText,
        incomplete: incompleteText,
        incompleteReason: repReason,
        completion: selfPct,
        leadsContacted: Number(leadsContacted),
        registrations: Number(registrations),
        offers: Number(offers),
        escalations,
        tomorrow,
        declaration,
      });
      if (res.ok) {
        setNotice(res.message);
        // Return to the check-in / attendance view. It is rebuilt from the
        // database row, so the Check-out button shows while still checked in.
        setTab("checkin");
        router.push("/staff/dashboard?tab=checkin");
        router.refresh();
      } else setError(res.message);
    });
  }

  const modeLabel =
    WORK_MODES.find((m) => m.value === attendance?.work_mode)?.label ?? (attendance?.work_mode || "Not recorded");
  const declarationLabel = DECLARATIONS.find((d) => d.value === attendance?.eod_declaration)?.label;

  const eveningLabel =
    attendance?.eod_status === "revision_requested"
      ? "Correction requested"
      : reportSubmitted
        ? attendance?.eod_status === "reviewed"
          ? "Reviewed"
          : attendance?.eod_status === "under_review"
            ? "Under review"
            : "Submitted — Waiting for Review"
        : "Pending";

  const tabs: { id: Tab; text: string }[] = [
    { id: "checkin", text: "Morning check-in" },
    { id: "tasks", text: `Task board (${openTasks.length})` },
    { id: "report", text: "Evening report" },
    { id: "history", text: "Attendance history" },
  ];

  return (
    <section aria-label="Attendance and daily plan" className="space-y-4">
      {/* Status banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 ${
          checkedOut
            ? "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60"
            : checkedIn
              ? "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10"
              : isLateNow
                ? "border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10"
                : "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
        }`}
      >
        <div className="flex items-start gap-3">
          {checkedIn ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" aria-hidden />
          ) : (
            <AlertTriangle className={`mt-0.5 h-5 w-5 ${isLateNow ? "text-red-600" : "text-amber-600"}`} aria-hidden />
          )}
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {checkedOut
                ? "Day completed"
                : checkedIn
                  ? `Checked in at ${fmtTime(new Date(attendance!.check_in_at))}`
                  : "You have not checked in yet"}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {now ? fmtDate(now) : ""}
              {checkedIn
                ? ` · ${modeLabel}${attendance!.is_late ? " · Late arrival" : ""}${
                    checkedOut
                      ? ` · Out ${fmtTime(new Date(attendance!.check_out_at!))}`
                      : reportSubmitted
                        ? " · Report submitted. Check out when you leave"
                        : " · File your end-of-day report before leaving"
                  }`
                : isLateNow
                  ? ` · Check-in window closed at ${LATE_AFTER}`
                  : ` · Check in before ${LATE_AFTER}`}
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
          {sessionActive && attendance?.id ? <CheckOutControl id={attendance.id} /> : null}
        </div>
      </div>

      {attendance?.eod_status === "revision_requested" ? (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          HR/Admin requested a report correction. {attendance.eod_review_comment || "Open the Evening report tab to update and resubmit."}
        </p>
      ) : null}

      {notice ? (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {error}
        </p>
      ) : null}

      {/* Today's checklist: tick what you finish, then file the report */}
      {sessionActive && !reportSubmitted ? (
        <div className={card}>
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Today&apos;s tasks</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {todayDone.length} of {todayTasks.length} done. Tick each task as you finish it.
              </p>
            </div>
            <Ring pct={pct} />
          </div>

          {todayTasks.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No tasks for today. Add one in the task board.
            </p>
          ) : (
            <ul className="mt-4 max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {todayTasks.map((t) => {
                const done = isDoneStatus(t.status);
                return (
                  <li key={t.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-emerald-600"
                        checked={done}
                        disabled={pending}
                        onChange={(e) => setStatus(t.id, e.target.checked ? "done" : "todo")}
                      />
                      <span className={`min-w-0 flex-1 text-sm ${done ? "text-slate-400 line-through" : "text-slate-900 dark:text-slate-100"}`}>
                        {t.title}
                      </span>
                      {t.priority && t.priority !== "normal" ? (
                        <span className="rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600 dark:border-slate-600 dark:text-slate-300">
                          {t.priority}
                        </span>
                      ) : null}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          <button className={`${primaryBtn} mt-4 w-full`} onClick={goToReport}>
            <FileText className="h-4 w-4" aria-hidden />
            File end-of-day report
          </button>
          <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
            Your ticked tasks are filled into the report automatically. Check out after you submit.
          </p>
        </div>
      ) : null}

      {/* Tabs */}
      <div ref={tabsRef} role="tablist" className="flex scroll-mt-20 gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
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

      {/* ---------------- Check-in tab ---------------- */}
      {tab === "checkin" && attendance?.has_details ? (
        <div className={card}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Today&apos;s check-in</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-4">
            {[
              ["Checked in", fmtTime(new Date(attendance!.check_in_at))],
              ["Work mode", modeLabel ?? "-"],
              ["Mood", attendance!.mood ? `${attendance!.mood} of 5 (${MOODS[attendance!.mood - 1]})` : "-"],
              ["Main focus", attendance!.focus || "Not specified"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">{v}</dd>
              </div>
            ))}
          </dl>
          {sessionActive && reportSubmitted ? (
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
              Your report is submitted. Use the Check out button above when you finish for the day.
            </p>
          ) : null}
          {checkedOut ? (
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
              You checked out at {fmtTime(new Date(attendance!.check_out_at!))}. You can check in again on the next working day.
            </p>
          ) : null}
          <button className={`${primaryBtn} mt-5`} onClick={() => setTab("tasks")}>
            Go to task board
          </button>
        </div>
      ) : null}

      {tab === "checkin" && !attendance?.has_details && checkedOut ? (
        <div className={card}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Day completed</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            You checked out at {fmtTime(new Date(attendance!.check_out_at!))}. You can check in again on the next working day.
          </p>
        </div>
      ) : null}

      {tab === "checkin" && !attendance?.has_details && !checkedOut ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={card}>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-sky-500" aria-hidden />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Your check-in</h2>
            </div>
            <p className="mt-4 text-center font-mono text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {currentTime}
            </p>
            <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
              Location is captured when you check in. Allow location access if your browser asks.
            </p>

            <div className="mt-5 space-y-5">
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                {checkedIn
                  ? "You are already checked in. Complete your plan below to build today's to-do list."
                  : "Your check-in time is recorded by the system when you submit."}
              </p>

              <div>
                <span className={label}>Work mode</span>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Work mode">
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
                <span className={label}>How are you feeling?</span>
                <div className="flex gap-2" role="radiogroup" aria-label="Mood from 1 to 5">
                  {MOODS.map((m, i) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={mood === i + 1}
                      onClick={() => setMood(i + 1)}
                      className={`flex-1 rounded-xl border px-2 py-2 text-center text-xs font-semibold ${mood === i + 1 ? chipOn : chipOff}`}
                    >
                      <span className="block text-sm">{i + 1}</span>
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="ci-focus" className={label}>Main focus today</label>
                <input
                  id="ci-focus"
                  className={input}
                  maxLength={200}
                  placeholder="For example: visa files, CAS follow-ups, interview preparation"
                  value={focus}
                  onChange={(e) => setFocus(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className={card}>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Build my to-do list</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Select the areas you will focus on. Tasks are created from your assigned leads.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {FOCUS_AREAS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  aria-pressed={areas.includes(a.key)}
                  onClick={() => toggle(areas, setAreas, a.key)}
                  className={`${chipBase} ${areas.includes(a.key) ? chipOn : chipOff}`}
                >
                  {a.label}
                  {a.stages.length ? ` (${areaCounts[a.key]})` : ""}
                </button>
              ))}
            </div>
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
              {estimatedTasks === 0
                ? "No areas selected. You can still check in and add tasks manually."
                : `${areas.length} area${areas.length === 1 ? "" : "s"} and ${studentIds.length + extraNames.length} student${studentIds.length + extraNames.length === 1 ? "" : "s"} selected. About ${estimatedTasks} tasks will be created.`}
            </p>

            <div className="mt-5">
              <span className={label}>Add tasks for specific students (optional)</span>
              {students.length === 0 && extraNames.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No leads are assigned to you yet. Import a list below or add tasks manually later.
                </p>
              ) : (
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {students.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={studentIds.includes(s.id)}
                      onClick={() => toggle(studentIds, setStudentIds, s.id)}
                      className={`${chipBase} ${studentIds.includes(s.id) ? chipOn : chipOff}`}
                    >
                      {s.name}
                    </button>
                  ))}
                  {extraNames.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setExtraNames(extraNames.filter((x) => x !== n))}
                      className={`${chipBase} ${chipOn}`}
                      title="Click to remove"
                    >
                      {n} (imported)
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <span className={label}>Import student list</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={ghostBtn} onClick={() => fileRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5" aria-hidden /> Upload CSV
                </button>
                <button type="button" className={ghostBtn} onClick={() => setPasteOpen((v) => !v)}>
                  <ClipboardPaste className="h-3.5 w-3.5" aria-hidden /> Paste names
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    onFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
              {pasteOpen ? (
                <div className="mt-3 space-y-2">
                  <textarea
                    className={`${input} min-h-24`}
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
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 lg:col-span-2">
            <button
              type="button"
              className={ghostBtn}
              onClick={() => {
                setMood(0);
                setFocus("");
                setAreas([]);
                setStudentIds([]);
                setExtraNames([]);
                setWorkMode("office");
              }}
            >
              Reset form
            </button>
            <button type="button" className={primaryBtn} onClick={handleCheckIn} disabled={pending}>
              <LogIn className="h-4 w-4" aria-hidden />
              {pending ? "Saving..." : checkedIn ? "Save plan and build my to-do list" : "Check in and build my to-do list"}
            </button>
          </div>
        </div>
      ) : null}

      {/* ---------------- Task board ---------------- */}
      {tab === "tasks" ? (
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Task board</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {openTasks.length} open, {doneTasks.length} completed
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex overflow-hidden rounded-xl border border-slate-300 text-xs font-semibold dark:border-slate-700">
                <button
                  className={`px-3 py-2 ${!showDone ? "bg-sky-600 text-white" : "text-slate-700 dark:text-slate-300"}`}
                  onClick={() => setShowDone(false)}
                >
                  Open
                </button>
                <button
                  className={`px-3 py-2 ${showDone ? "bg-sky-600 text-white" : "text-slate-700 dark:text-slate-300"}`}
                  onClick={() => setShowDone(true)}
                >
                  Completed
                </button>
              </div>
              <Link href="/staff/tasks" className={ghostBtn}>
                Open My Tasks
              </Link>
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <label htmlFor="quick-task" className="sr-only">New task title</label>
            <input
              id="quick-task"
              className={input}
              placeholder="Add a task for today"
              value={newTitle}
              maxLength={160}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newTitle.trim()) addTask();
              }}
            />
            <button className={primaryBtn} onClick={addTask} disabled={pending || !newTitle.trim()}>
              <Plus className="h-4 w-4" aria-hidden /> Add
            </button>
          </div>

          {visibleTasks.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {showDone
                ? "No completed tasks yet."
                : checkedIn
                  ? "No open tasks. Add one above or review My Tasks."
                  : "No open tasks. Check in to build your to-do list automatically."}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {visibleTasks.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-semibold ${isDoneStatus(t.status) ? "text-slate-400 line-through" : "text-slate-900 dark:text-slate-100"}`}>
                      {t.title}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500 dark:text-slate-400">
                      {t.priority ? <span className="capitalize">{t.priority} priority</span> : null}
                      {t.due ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden />
                          Due {new Date(t.due).toLocaleString("en-GB", { timeZone: TIMEZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })}
                        </span>
                      ) : null}
                      {t.progress > 0 ? <span>{t.progress}% complete</span> : null}
                    </p>
                  </div>
                  <label className="sr-only" htmlFor={`st-${t.id}`}>Status for {t.title}</label>
                  <select
                    id={`st-${t.id}`}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    value={isDoneStatus(t.status) ? "done" : t.status}
                    disabled={pending}
                    onChange={(e) => setStatus(t.id, e.target.value)}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {/* ---------------- Attendance history (existing Attendance Center) ---------------- */}
      {tab === "history" ? <div>{historySlot}</div> : null}

      {/* ---------------- Evening report ---------------- */}
      {tab === "report" && !checkedIn ? (
        <div className={card}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Evening report</h2>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            Check in first. The evening report is available once your day has started.
          </p>
        </div>
      ) : null}

      {tab === "report" && checkedIn && reportSubmitted ? (
        <div className={card}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Evening report submitted</h2>
          <p className="mt-1 text-sm font-semibold text-sky-700 dark:text-sky-300">
            {attendance?.eod_status === "reviewed" ? "Reviewed" : attendance?.eod_status === "under_review" ? "Under Review" : "Submitted – Waiting for Review"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {checkedOut ? `Out at ${fmtTime(new Date(attendance!.check_out_at!))}` : "Not checked out yet"}
            {declarationLabel ? ` · Declaration: ${declarationLabel}` : ""}
            {attendance!.eod_completion != null ? ` · Completion ${attendance!.eod_completion}%` : ""}
          </p>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            {[
              ["Leads contacted", attendance!.eod_leads_contacted ?? 0],
              ["Registrations", attendance!.eod_registrations ?? 0],
              ["Offers / CAS / COE", attendance!.eod_offers ?? 0],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="text-lg font-bold text-slate-900 dark:text-slate-100">{v}</dd>
              </div>
            ))}
          </dl>
          {[
            ["Completed today", attendance!.eod_summary],
            ["Not completed", attendance!.eod_incomplete],
            ["Reason", attendance!.eod_incomplete_reason],
            ["Escalations and issues", attendance!.eod_blockers],
            ["Tomorrow's top priorities", attendance!.eod_tomorrow],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={String(k)} className="mt-4">
                <p className={label}>{k}</p>
                <p className="whitespace-pre-line text-sm text-slate-800 dark:text-slate-200">{v}</p>
              </div>
            ))}
        </div>
      ) : null}

      {tab === "report" && checkedIn && !reportSubmitted ? (
        <div className="space-y-4">
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            {attendance?.eod_status === "revision_requested"
              ? `HR/Admin requested a correction: ${attendance.eod_review_comment || "Review your report and submit the corrected version."}`
              : "Required: file this report before you leave. Completed and pending tasks are filled in from your checklist, and you can edit them."}
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className={`${card} text-center`}>
              <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">{todayDone.length}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Tasks done</p>
            </div>
            <div className={`${card} text-center`}>
              <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">{todayOpen.length}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Incomplete</p>
            </div>
          </div>

          <div className={`${card} space-y-5`}>
            <div className="grid gap-5 sm:grid-cols-2">
              <p className="self-end rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                Submitting the report does not check you out. Use the Check out button when you leave.
              </p>
              <div>
                <label htmlFor="co-pct" className={label}>Self-assessment: {selfPct}%</label>
                <input
                  id="co-pct"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  className="w-full accent-sky-600"
                  value={selfPct}
                  onChange={(e) => setRepPct(Number(e.target.value))}
                />
                <p className="text-xs text-slate-500 dark:text-slate-400">Starts at your checklist completion ({pct}%).</p>
              </div>
            </div>

            <div>
              <label htmlFor="rep-done" className={label}>Tasks completed today</label>
              <textarea id="rep-done" className={`${input} min-h-28`} maxLength={4000} value={completedText} onChange={(e) => setRepCompleted(e.target.value)} placeholder="Tick tasks in your checklist, or list what you completed here" />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="rep-inc" className={label}>Tasks not completed</label>
                <textarea id="rep-inc" className={`${input} min-h-24`} maxLength={4000} value={incompleteText} onChange={(e) => setRepIncomplete(e.target.value)} />
              </div>
              <div>
                <label htmlFor="rep-reason" className={label}>Reason for incomplete tasks</label>
                <textarea id="rep-reason" className={`${input} min-h-24`} maxLength={2000} value={repReason} onChange={(e) => setRepReason(e.target.value)} placeholder="For example: waiting on the student, system issue, management dependency" />
              </div>
            </div>
          </div>

          <div className={card}>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Numbers for today</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              {[
                ["Leads contacted", leadsContacted, setLeadsContacted, "num-leads"],
                ["Registrations", registrations, setRegistrations, "num-reg"],
                ["Offers / CAS / COE", offers, setOffers, "num-off"],
              ].map(([text, value, setter, id]) => (
                <div key={String(id)}>
                  <label htmlFor={String(id)} className={label}>{String(text)}</label>
                  <input
                    id={String(id)}
                    type="number"
                    min={0}
                    max={9999}
                    inputMode="numeric"
                    className={input}
                    value={String(value)}
                    onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className={`${card} space-y-5`}>
            <div>
              <label htmlFor="rep-esc" className={label}>Escalations and issues</label>
              <textarea id="rep-esc" className={`${input} min-h-24`} maxLength={2000} value={escalations} onChange={(e) => setEscalations(e.target.value)} placeholder="Student issues handled, urgent matters raised" />
            </div>
            <div>
              <label htmlFor="rep-tom" className={label}>Tomorrow&apos;s top 3 priorities</label>
              <textarea id="rep-tom" className={`${input} min-h-24`} maxLength={2000} value={tomorrow} onChange={(e) => setTomorrow(e.target.value)} placeholder={"1. \n2. \n3. "} />
            </div>
          </div>

          <div className={card}>
            <span className={label}>Self-declaration (required)</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Self-declaration">
              {DECLARATIONS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  role="radio"
                  aria-checked={declaration === d.value}
                  onClick={() => setDeclaration(d.value)}
                  className={`${chipBase} ${declaration === d.value ? chipOn : chipOff}`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button className={primaryBtn} onClick={submitReport} disabled={pending || !declaration}>
              <FileText className="h-4 w-4" aria-hidden />
              {pending ? "Submitting..." : "Submit evening report"}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
