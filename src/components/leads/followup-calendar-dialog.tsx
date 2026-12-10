"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronLeft, ChevronRight, Save, X } from "lucide-react";
import { FOLLOWUP_TYPES } from "@/lib/leads/types";
import { updateFollowupAction } from "@/app/admin/leads/follow-ups/followup-edit-actions";

const TZ = "Asia/Colombo";

export type FollowupItem = {
  id: string;
  leadName: string;
  type: string;
  notes: string;
  outcome: string | null;
  nextAt: string | null; // ISO
  createdAt: string; // ISO
};

const colomboDate = (iso: string | Date) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const colomboTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const label = "mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-400";
const field =
  "w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60";

export function FollowupCalendarDialog({ followup, canEdit = true }: { followup: FollowupItem; canEdit?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const initialDate = followup.nextAt ? colomboDate(followup.nextAt) : "";
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(followup.nextAt ? colomboTime(followup.nextAt) : "09:00");
  const [type, setType] = useState(followup.type);
  const [notes, setNotes] = useState(followup.notes);
  const [outcome, setOutcome] = useState(followup.outcome ?? "");

  const todayKey = colomboDate(new Date());
  const anchor = initialDate || todayKey;
  const [view, setView] = useState({ y: Number(anchor.slice(0, 4)), m: Number(anchor.slice(5, 7)) - 1 });

  const cells = useMemo(() => {
    const startDay = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
    const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    const list: (string | null)[] = Array.from({ length: startDay }, () => null);
    for (let d = 1; d <= days; d++) {
      list.push(`${view.y}-${String(view.m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
    return list;
  }, [view]);

  function shift(delta: number) {
    setView((v) => {
      const next = new Date(Date.UTC(v.y, v.m + delta, 1));
      return { y: next.getUTCFullYear(), m: next.getUTCMonth() };
    });
  }

  function save() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await updateFollowupAction({ id: followup.id, type, notes, outcome, nextDate: date, nextTime: time });
      if (res.ok) {
        setNotice(res.message);
        router.refresh();
      } else setError(res.message);
    });
  }

  const chipText = followup.nextAt
    ? `Next: ${new Date(followup.nextAt).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}`
    : "No next date";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl bg-indigo-500/15 px-3 py-2 text-xs font-bold text-indigo-200 hover:bg-indigo-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        aria-label={`Open calendar for ${followup.leadName}`}
      >
        <CalendarClock className="h-4 w-4" aria-hidden />
        {chipText}
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Follow-up calendar">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-100">{followup.leadName}</h2>
                <p className="text-xs text-slate-400">
                  Recorded {new Date(followup.createdAt).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="grid flex-1 gap-6 overflow-y-auto px-6 py-5 md:grid-cols-2">
              {/* Calendar */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800">
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                  </button>
                  <p className="text-sm font-bold text-slate-100">
                    {MONTHS[view.m]} {view.y}
                  </p>
                  <button type="button" onClick={() => shift(1)} aria-label="Next month" className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800">
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
                  {WEEKDAYS.map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-7 gap-1">
                  {cells.map((key, i) =>
                    key ? (
                      <button
                        key={key}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setDate(key)}
                        aria-pressed={date === key}
                        className={`aspect-square rounded-lg text-xs font-semibold transition-colors ${
                          date === key
                            ? "bg-indigo-600 text-white"
                            : key === todayKey
                              ? "border border-indigo-400 text-indigo-200 hover:bg-slate-800"
                              : "text-slate-200 hover:bg-slate-800"
                        } disabled:cursor-default`}
                      >
                        {Number(key.slice(8))}
                      </button>
                    ) : (
                      <span key={`blank-${i}`} />
                    ),
                  )}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div>
                    <label className={label} htmlFor="fu-date">Date</label>
                    <input id="fu-date" type="date" className={field} value={date} disabled={!canEdit} onChange={(e) => setDate(e.target.value)} />
                  </div>
                  <div>
                    <label className={label} htmlFor="fu-time">Time</label>
                    <input id="fu-time" type="time" className={field} value={time} disabled={!canEdit} onChange={(e) => setTime(e.target.value)} />
                  </div>
                </div>
                {canEdit && date ? (
                  <button type="button" onClick={() => setDate("")} className="mt-2 text-xs font-semibold text-slate-400 hover:text-slate-200">
                    Clear next follow-up date
                  </button>
                ) : null}
              </div>

              {/* Details */}
              <div className="space-y-4">
                <div>
                  <label className={label} htmlFor="fu-type">Interaction type</label>
                  <select id="fu-type" className={`${field} capitalize`} value={type} disabled={!canEdit} onChange={(e) => setType(e.target.value)}>
                    {FOLLOWUP_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor="fu-notes">Description / notes</label>
                  <textarea id="fu-notes" className={`${field} min-h-32`} value={notes} disabled={!canEdit} maxLength={5000} onChange={(e) => setNotes(e.target.value)} />
                </div>
                <div>
                  <label className={label} htmlFor="fu-outcome">Outcome</label>
                  <input id="fu-outcome" className={field} value={outcome} disabled={!canEdit} maxLength={1000} onChange={(e) => setOutcome(e.target.value)} placeholder="Optional" />
                </div>
                {error ? (
                  <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>
                ) : null}
                {notice ? (
                  <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{notice}</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-800 px-6 py-4">
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800">
                Close
              </button>
              {canEdit ? (
                <button
                  type="button"
                  onClick={save}
                  disabled={pending || !notes.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden /> {pending ? "Saving..." : "Save changes"}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}