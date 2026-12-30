"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RecordingPlayer } from "@/components/monitoring/recording-player";
import { DeleteDayButton, DownloadRecordingButton } from "@/components/monitoring/admin-controls";
import { monitoringPersonPath } from "@/lib/monitoring/policy";

export type HistoryStaffDay = {
  userId: string;
  name: string;
  day: string;
  dayLabel: string;
  active: string;
  desktop: string;
  screenshots: number;
};

export function HistoryBrowser({ rows, today }: { rows: HistoryStaffDay[]; today: string }) {
  const staff = useMemo(() => {
    const grouped = new Map<string, { userId: string; name: string; days: HistoryStaffDay[] }>();
    for (const row of rows) {
      const current = grouped.get(row.userId) ?? { userId: row.userId, name: row.name, days: [] };
      current.days.push(row);
      grouped.set(row.userId, current);
    }
    return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const [userId, setUserId] = useState(staff[0]?.userId ?? "");
  const selected = staff.find((item) => item.userId === userId) ?? staff[0] ?? null;
  const [day, setDay] = useState(selected?.days[0]?.day ?? today);
  const current = selected?.days.find((item) => item.day === day) ?? selected?.days[0] ?? null;

  if (!staff.length) return <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">No monitoring history saved yet.</p>;

  return (
    <div className="grid grid-cols-1 items-start gap-5 @4xl:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
      <ul className="max-h-[42rem] space-y-2 overflow-y-auto pr-1">
        {staff.map((person) => {
          const latest = person.days[0]!;
          const active = person.userId === selected?.userId;
          return (
            <li key={person.userId}>
              <button
                type="button"
                onClick={() => {
                  setUserId(person.userId);
                  setDay(person.days[0]!.day);
                }}
                className={`w-full rounded-xl border px-3 py-3 text-left ${active ? "border-sky-500 bg-sky-50 dark:bg-sky-500/10" : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"}`}
              >
                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{person.name}</span>
                <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{person.days.length} saved day{person.days.length === 1 ? "" : "s"} · live video on {latest.dayLabel}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {selected && current ? (
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">{selected.name}</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">{current.active} active · {current.desktop} computer use · saved live video</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={monitoringPersonPath(selected.userId, current.day === today ? undefined : current.day)} className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300">Open full day</Link>
              <DownloadRecordingButton userId={selected.userId} day={current.day} name={selected.name} />
              <DeleteDayButton userId={selected.userId} name={selected.name} day={current.day} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {selected.days.map((item) => (
              <button
                key={item.day}
                type="button"
                onClick={() => setDay(item.day)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${item.day === current.day ? "bg-sky-600 text-white" : "border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200"}`}
              >
                {item.dayLabel}
              </button>
            ))}
          </div>
          <RecordingPlayer key={`${selected.userId}-${current.day}`} userId={selected.userId} day={current.day} name={selected.name} />
        </div>
      ) : null}
    </div>
  );
}
