"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Download, FileText, ListTodo } from "lucide-react";

export type HistoryTaskDay = {
  date: string;
  total: number;
  completed: number;
  pending: number;
  inProgress: number;
  blocked: number;
  tasks: Array<{ id: string; title: string; status: string; priority: string | null }>;
};

export type HistoryReport = {
  id: string;
  date: string;
  status: string;
  completed: number;
  pending: number;
  total: number;
  submittedAt: string | null;
  hasPdf: boolean;
  leadContacted: number;
};

type RangeKey = "today" | "week" | "month" | "custom";

type Props = {
  leadFollowupsSlot: ReactNode;
  staffFollowupsSlot?: ReactNode;
  taskDays: HistoryTaskDay[];
  reports: HistoryReport[];
  initialView?: "leads" | "staff" | "tasks" | "reports" | "analytics";
};

const card =
  "rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-6";

function inRange(date: string, range: RangeKey, customFrom: string, customTo: string, today: string) {
  if (range === "today") return date === today;
  if (range === "custom") {
    if (customFrom && date < customFrom) return false;
    if (customTo && date > customTo) return false;
    return true;
  }
  const end = new Date(`${today}T12:00:00`);
  const start = new Date(end);
  if (range === "week") start.setDate(start.getDate() - 6);
  if (range === "month") start.setDate(start.getDate() - 29);
  const startKey = start.toISOString().slice(0, 10);
  return date >= startKey && date <= today;
}

function Donut({ completed, total }: { completed: number; total: number }) {
  const pct = total ? Math.round((completed / total) * 100) : 0;
  const r = 36;
  const c = 2 * Math.PI * r;
  return (
    <svg width="100" height="100" viewBox="0 0 100 100" role="img" aria-label={`${pct}% complete`}>
      <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-slate-200 dark:stroke-slate-700" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (c * pct) / 100}
        transform="rotate(-90 50 50)"
        className="stroke-emerald-500"
      />
      <text x="50" y="54" textAnchor="middle" className="fill-slate-900 text-sm font-bold dark:fill-slate-100">
        {pct}%
      </text>
    </svg>
  );
}

export function MyFollowupHub({
  leadFollowupsSlot,
  staffFollowupsSlot,
  taskDays,
  reports,
  initialView = "leads",
}: Props) {
  const [view, setView] = useState(initialView);
  const [selectedDate, setSelectedDate] = useState<string | null>(taskDays[0]?.date ?? null);
  const [range, setRange] = useState<RangeKey>("week");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });

  const filteredTaskDays = useMemo(
    () => taskDays.filter((d) => inRange(d.date, range, customFrom, customTo, today)),
    [taskDays, range, customFrom, customTo, today],
  );
  const filteredReports = useMemo(
    () => reports.filter((r) => inRange(r.date, range, customFrom, customTo, today)),
    [reports, range, customFrom, customTo, today],
  );

  const analytics = useMemo(() => {
    const totals = filteredTaskDays.reduce(
      (acc, d) => {
        acc.total += d.total;
        acc.completed += d.completed;
        acc.pending += d.pending;
        acc.inProgress += d.inProgress;
        acc.blocked += d.blocked;
        return acc;
      },
      { total: 0, completed: 0, pending: 0, inProgress: 0, blocked: 0 },
    );
    const leadContacted = filteredReports.reduce((sum, r) => sum + r.leadContacted, 0);
    const reportsSubmitted = filteredReports.filter((r) =>
      ["submitted", "under_review", "reviewed"].includes(r.status),
    ).length;
    return { ...totals, leadContacted, reportsSubmitted };
  }, [filteredTaskDays, filteredReports]);

  const selectedDay = filteredTaskDays.find((d) => d.date === selectedDate) ?? filteredTaskDays[0] ?? null;

  const tabs = [
    { id: "leads" as const, label: "Lead follow-ups" },
    { id: "staff" as const, label: "HR/Admin follow-ups" },
    { id: "tasks" as const, label: "Task history" },
    { id: "reports" as const, label: "Report history" },
    { id: "analytics" as const, label: "Productivity" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1 border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setView(t.id)}
            className={`border-b-2 px-4 py-2.5 text-sm font-semibold ${
              view === t.id
                ? "border-sky-500 text-sky-700"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {view !== "leads" && view !== "staff" ? (
        <div className="flex flex-wrap items-end gap-3">
          {(
            [
              ["today", "Today"],
              ["week", "This week"],
              ["month", "This month"],
              ["custom", "Custom"],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRange(id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                range === id
                  ? "border-sky-500 bg-sky-50 text-sky-800"
                  : "border-[var(--border)] text-[var(--text-secondary)]"
              }`}
            >
              {text}
            </button>
          ))}
          {range === "custom" ? (
            <>
              <input
                type="date"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
              />
              <input
                type="date"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {view === "leads" ? leadFollowupsSlot : null}
      {view === "staff" ? staffFollowupsSlot : null}

      {view === "tasks" ? (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <aside className={`${card} space-y-2`}>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Working dates</h2>
            {filteredTaskDays.length === 0 ? (
              <p className="text-sm text-slate-500">No task history in this range.</p>
            ) : (
              filteredTaskDays.map((d) => {
                const pct = d.total ? Math.round((d.completed / d.total) * 100) : 0;
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => setSelectedDate(d.date)}
                    className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                      selectedDay?.date === d.date
                        ? "border-sky-500 bg-sky-50 dark:bg-sky-500/10"
                        : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    }`}
                  >
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{d.date}</p>
                    <p className="text-xs text-slate-500">
                      {d.completed}/{d.total} done · {pct}%
                    </p>
                  </button>
                );
              })
            )}
          </aside>
          <section className={card}>
            {selectedDay ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{selectedDay.date}</h2>
                    <p className="text-xs text-slate-500">
                      Total {selectedDay.total} · Completed {selectedDay.completed} · Pending {selectedDay.pending} ·
                      In progress {selectedDay.inProgress} · Blocked {selectedDay.blocked}
                    </p>
                  </div>
                  <Donut completed={selectedDay.completed} total={selectedDay.total} />
                </div>
                <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {selectedDay.tasks.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                      <span className="text-slate-900 dark:text-slate-100">{t.title}</span>
                      <span className="rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600 dark:border-slate-600 dark:text-slate-300">
                        {t.status.replaceAll("_", " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-slate-500">Select a date to view tasks.</p>
            )}
          </section>
        </div>
      ) : null}

      {view === "reports" ? (
        <section className={card}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Report history</h2>
          {filteredReports.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No reports in this range.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {filteredReports.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{r.date}</p>
                    <p className="text-xs text-slate-500">
                      {r.status.replaceAll("_", " ")} · {r.completed}/{r.total} tasks · {r.leadContacted} leads
                      contacted
                      {r.submittedAt
                        ? ` · submitted ${new Date(r.submittedAt).toLocaleString("en-GB", { timeZone: "Asia/Colombo" })}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={r.date === today ? "/staff/end-of-day-report" : `/staff/end-of-day-report`}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden />
                      Open
                    </Link>
                    {r.hasPdf || ["submitted", "under_review", "reviewed"].includes(r.status) ? (
                      <a
                        href={`/api/reports/daily/${r.id}/pdf`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden />
                        PDF
                      </a>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {view === "analytics" ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Total tasks", analytics.total],
              ["Completed", analytics.completed],
              ["Pending", analytics.pending],
              ["In progress", analytics.inProgress],
              ["Blocked", analytics.blocked],
              ["Leads contacted", analytics.leadContacted],
              ["Reports submitted", analytics.reportsSubmitted],
            ].map(([label, value]) => (
              <div key={String(label)} className={card}>
                <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
                <p className="text-xs font-medium text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          <section className={card}>
            <div className="flex flex-wrap items-center gap-6">
              <Donut completed={analytics.completed} total={analytics.total} />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Completion trend</h2>
                <div className="mt-3 flex h-32 items-end gap-1">
                  {filteredTaskDays
                    .slice()
                    .reverse()
                    .slice(0, 14)
                    .reverse()
                    .map((d) => {
                      const pct = d.total ? Math.round((d.completed / d.total) * 100) : 0;
                      return (
                        <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                          <div
                            className="w-full rounded-t bg-sky-500/80"
                            style={{ height: `${Math.max(pct, 4)}%`, minHeight: 4 }}
                            title={`${d.date}: ${pct}%`}
                          />
                          <span className="text-[9px] text-slate-400">{d.date.slice(5)}</span>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </section>
          <p className="text-xs text-slate-500">
            Analytics use your own task and report records only.{" "}
            <Link href="/staff/task-board" className="font-semibold text-sky-600">
              <ListTodo className="mr-1 inline h-3.5 w-3.5" aria-hidden />
              Open today&apos;s board
            </Link>
          </p>
        </div>
      ) : null}
    </div>
  );
}
