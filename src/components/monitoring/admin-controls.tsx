"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Loader2, Trash2, Unplug, X } from "lucide-react";
import { deleteMonitoringHistoryAction, deleteScreenshotAction, removeMonitorDeviceAction, saveMonitoringSettingsAction } from "@/app/monitoring-actions";
import { downloadDayVideo } from "@/components/monitoring/recording-player";
import { useMailConfirm } from "@/components/comms/mail-confirm";
import { agreementText, type MonitoringSettings } from "@/lib/monitoring/policy";

const field = "mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50";
const danger = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-300";

type Outcome = { ok: boolean; message: string };

function Result({ result }: { result: Outcome | null }) {
  if (!result) return null;
  return <p role="status" className={`text-xs font-semibold ${result.ok ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300"}`}>{result.message}</p>;
}

export function AutoRefresh({ every = 60_000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, every);
    return () => window.clearInterval(timer);
  }, [router, every]);
  return null;
}

export function MonitoringSettingsForm({ settings }: { settings: MonitoringSettings }) {
  const [saved, setSaved] = useState(settings);
  const [form, setForm] = useState(settings);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Outcome | null>(null);
  const set = <K extends keyof MonitoringSettings>(key: K, value: MonitoringSettings[K]) => {
    setResult(null);
    setForm((current) => ({ ...current, [key]: value }));
  };
  const changed = agreementText(form).join("\n") !== agreementText(saved).join("\n");
  const check = "flex items-start gap-2 text-xs font-semibold text-[var(--text-secondary)]";

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const outcome = await saveMonitoringSettingsAction(form).catch(() => ({ ok: false, message: "Monitoring settings could not be saved. Try again." }));
          setResult(outcome);
          if (outcome.ok) setSaved(form);
        });
      }}
    >
      <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-elevated)] px-3 py-3">
        <span>
          <span className="block text-sm font-bold text-[var(--text-primary)]">Monitoring</span>
          <span className="block text-xs text-[var(--text-secondary)]">{form.enabled ? "On for staff and HR who accept the agreement" : "Off. Staff are not asked and nothing is recorded."}</span>
        </span>
        <input type="checkbox" role="switch" checked={form.enabled} onChange={(event) => set("enabled", event.target.checked)} className="size-5 accent-[var(--accent)]" />
      </label>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-xs font-bold text-[var(--text-primary)]">When monitoring runs</legend>
        <label className={check}><input type="radio" name="schedule" checked={form.followShift} onChange={() => set("followShift", true)} /> From when staff open the portal until they check out</label>
        <label className={check}><input type="radio" name="schedule" checked={!form.followShift} onChange={() => set("followShift", false)} /> Only during fixed working hours</label>
        {!form.followShift ? (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Weekday start<input type="time" required value={form.weekdayStart} onChange={(event) => set("weekdayStart", event.target.value)} className={field} /></label>
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Weekday end<input type="time" required value={form.weekdayEnd} onChange={(event) => set("weekdayEnd", event.target.value)} className={field} /></label>
            <label className={`col-span-2 ${check}`}><input type="checkbox" checked={form.saturdayEnabled} onChange={(event) => set("saturdayEnabled", event.target.checked)} /> Monitor on Saturdays</label>
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Saturday start<input type="time" required disabled={!form.saturdayEnabled} value={form.saturdayStart} onChange={(event) => set("saturdayStart", event.target.value)} className={field} /></label>
            <label className="text-xs font-semibold text-[var(--text-secondary)]">Saturday end<input type="time" required disabled={!form.saturdayEnabled} value={form.saturdayEnd} onChange={(event) => set("saturdayEnd", event.target.value)} className={field} /></label>
          </div>
        ) : null}
      </fieldset>

      <div className="space-y-3">
        <label className={check}><input type="checkbox" checked={form.desktopEnabled} onChange={(event) => set("desktopEnabled", event.target.checked)} /> Record apps, browser tabs and websites with GG Work Monitor</label>
        <label className={check}><input type="checkbox" checked={form.screenshotsEnabled} onChange={(event) => set("screenshotsEnabled", event.target.checked)} /> Live screen view and saved screen video</label>
        <label className="block max-w-56 text-xs font-semibold text-[var(--text-secondary)]">Minutes between older screenshot saves<input type="number" min={5} max={60} required disabled={!form.screenshotsEnabled} value={form.screenshotMinutes || ""} onChange={(event) => set("screenshotMinutes", Number(event.target.value))} className={field} /></label>
      </div>
      <p className="text-xs text-[var(--text-muted)]">Monitoring history, including live screen recordings, is kept until an admin deletes it. Nothing is deleted automatically.</p>

      <details className="rounded-xl border border-[var(--border)] px-3 py-2.5">
        <summary className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]">Preview the agreement staff will see</summary>
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-5 text-[var(--text-secondary)]">
          {agreementText(form).map((line) => <li key={line}>{line}</li>)}
        </ul>
      </details>
      {changed ? <p className="text-xs text-amber-700 dark:text-amber-300">These changes update the agreement. Monitoring for each staff member pauses until they accept the new version.</p> : null}
      <Result result={result} />
      <button type="submit" disabled={pending} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save monitoring settings
      </button>
    </form>
  );
}

function useDelete() {
  const [confirm, dialog] = useMailConfirm();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Outcome | null>(null);
  async function run(title: string, message: string, action: () => Promise<Outcome>, confirmLabel = "Delete", icon = Trash2) {
    if (!(await confirm({ title, message, confirmLabel, icon, danger: true }))) return;
    setResult(null);
    start(async () => {
      setResult(await action().catch(() => ({ ok: false, message: "That could not be completed. Try again." })));
    });
  }
  return { run, dialog, pending, result };
}

export function DownloadRecordingButton({ userId, day, name }: { userId: string; day: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setMessage(null);
    try {
      await downloadDayVideo(userId, day, name);
      setMessage(null);
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : "The video could not be downloaded. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" disabled={busy} onClick={() => void download()} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline disabled:opacity-60 dark:text-sky-300">
        {busy ? <Loader2 className="size-3 animate-spin" /> : <Download className="size-3" />} Download video
      </button>
      {message ? <span className="max-w-40 text-right text-[11px] font-normal text-slate-500 dark:text-slate-400">{message}</span> : null}
    </span>
  );
}

export function DeleteDayButton({ userId, name, day, label }: { userId: string; name: string; day: string; label?: string }) {
  const { run, dialog, pending, result } = useDelete();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      {dialog}
      <button type="button" disabled={pending} aria-label={`Delete ${name}'s monitoring history for ${day}`} className={danger}
        onClick={() => void run("Delete this day's history?", `${name}'s activity, apps and screen video for ${day} will be permanently deleted.`, () => deleteMonitoringHistoryAction({ userId, from: day, to: day }))}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />} {label ?? "Delete"}
      </button>
      {result && !result.ok ? <Result result={result} /> : null}
    </span>
  );
}

export function DeleteRangeForm({ people, today, earliest }: { people: { id: string; name: string }[]; today: string; earliest: string }) {
  const [userId, setUserId] = useState("");
  const [from, setFrom] = useState(earliest);
  const [to, setTo] = useState(earliest);
  const { run, dialog, pending, result } = useDelete();
  const who = userId === "all" ? "all staff" : people.find((person) => person.id === userId)?.name ?? "this staff member";
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!userId) return;
        void run("Delete monitoring history?", `All monitoring activity, apps and screen video for ${who} from ${from} to ${to} will be permanently deleted.`,
          () => deleteMonitoringHistoryAction({ userId: userId === "all" ? null : userId, from, to }));
      }}
    >
      {dialog}
      <label className="block text-xs font-semibold text-[var(--text-secondary)]">Staff member
        <select required value={userId} onChange={(event) => setUserId(event.target.value)} className={field}>
          <option value="" disabled>Choose a staff member</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          <option value="all">All staff</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-[var(--text-secondary)]">From<input type="date" required max={to || today} value={from} onChange={(event) => setFrom(event.target.value)} className={field} /></label>
        <label className="text-xs font-semibold text-[var(--text-secondary)]">To<input type="date" required min={from} max={today} value={to} onChange={(event) => setTo(event.target.value)} className={field} /></label>
      </div>
      <button type="submit" disabled={pending || !userId || !from || !to || from > to} className={danger}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />} Delete history
      </button>
      <Result result={result} />
    </form>
  );
}

export function RemoveComputerButton({ id, name }: { id: string; name: string }) {
  const { run, dialog, pending, result } = useDelete();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      {dialog}
      <button type="button" disabled={pending} aria-label={`Remove ${name}`} className={danger}
        onClick={() => void run("Remove this computer?", `${name} will stop sending app and tab activity. Saved history stays.`, () => removeMonitorDeviceAction(id), "Remove", Unplug)}>
        <Unplug className="size-3.5" /> Remove
      </button>
      {result && !result.ok ? <Result result={result} /> : null}
    </span>
  );
}

type Shot = { id: string; time: string; caption: string };

export function ScreenshotGallery({ shots }: { shots: Shot[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirm, dialog] = useMailConfirm();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const index = openId ? shots.findIndex((shot) => shot.id === openId) : -1;
  const open = index >= 0 ? shots[index] : null;
  const step = (by: number) => {
    const next = shots[Math.min(shots.length - 1, Math.max(0, index + by))];
    if (next) setOpenId(next.id);
  };

  useEffect(() => {
    if (index < 0 || dialog) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenId(null);
      if (event.key === "ArrowLeft") setOpenId(shots[Math.max(0, index - 1)]!.id);
      if (event.key === "ArrowRight") setOpenId(shots[Math.min(shots.length - 1, index + 1)]!.id);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [index, shots, dialog]);

  async function remove(shot: Shot) {
    if (!(await confirm({ title: "Delete this screenshot?", message: `The screenshot from ${shot.time} will be permanently deleted.`, confirmLabel: "Delete", icon: Trash2, danger: true }))) return;
    setError(null);
    start(async () => {
      const outcome = await deleteScreenshotAction(shot.id).catch(() => ({ ok: false, message: "Screenshot could not be deleted. Try again." }));
      if (outcome.ok) setOpenId(null);
      else setError(outcome.message);
    });
  }

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4">
        {shots.map((shot) => (
          <li key={shot.id}>
            <button type="button" onClick={() => { setError(null); setOpenId(shot.id); }} className="block w-full overflow-hidden rounded-xl border border-[var(--border)] text-left hover:border-[var(--accent)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/monitoring/screenshot?id=${shot.id}`} alt={`Screenshot at ${shot.time}`} loading="lazy" className="aspect-video w-full bg-[var(--bg-elevated)] object-cover" />
              <span className="block px-2.5 py-2">
                <span className="block text-xs font-bold tabular-nums text-[var(--text-primary)]">{shot.time}</span>
                <span className="block truncate text-[11px] text-[var(--text-muted)]" title={shot.caption}>{shot.caption}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <div role="dialog" aria-modal="true" aria-label={`Screenshot at ${open.time}`} className="fixed inset-0 z-[85] flex flex-col bg-slate-950/90 p-4">
          <div className="mb-3 flex items-center justify-between gap-3 text-white">
            <p className="min-w-0 truncate text-sm"><span className="font-bold">{open.time}</span> · {open.caption}</p>
            <div className="flex shrink-0 gap-2">
              <button type="button" disabled={pending} onClick={() => void remove(open)} className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold hover:bg-rose-700 disabled:opacity-60">
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Delete
              </button>
              <button type="button" autoFocus aria-label="Close screenshot" onClick={() => setOpenId(null)} className="rounded-lg bg-white/10 p-2 hover:bg-white/20"><X className="size-5" /></button>
            </div>
          </div>
          {error ? <p role="alert" className="mb-2 text-xs text-rose-300">{error}</p> : null}
          <div className="relative flex min-h-0 flex-1 items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/monitoring/screenshot?id=${open.id}`} alt={`Screenshot at ${open.time}`} className="max-h-full max-w-full rounded-lg object-contain" />
          </div>
          <div className="mt-3 flex items-center justify-center gap-3 text-sm text-white">
            <button type="button" aria-label="Previous screenshot" disabled={index === 0} onClick={() => step(-1)} className="rounded-lg bg-white/10 p-2 disabled:opacity-30"><ChevronLeft className="size-5" /></button>
            {index + 1} / {shots.length}
            <button type="button" aria-label="Next screenshot" disabled={index === shots.length - 1} onClick={() => step(1)} className="rounded-lg bg-white/10 p-2 disabled:opacity-30"><ChevronRight className="size-5" /></button>
          </div>
        </div>
      ) : null}
      {dialog}
    </>
  );
}
