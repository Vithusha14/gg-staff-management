"use client";

import { useEffect, useRef, useState } from "react";
import { BellRing, X } from "lucide-react";
import { tickRemindersAction } from "@/app/reminder-actions";
import type { DueAlert } from "@/lib/reminders/types";
import { brandedNotification } from "@/lib/connect/ringtone";

function playPhoneStyleRing() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    // Two short beeps like a phone alert
    for (const [i, freq] of [880, 988].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.2, now + 0.02 + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18 + i * 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.22);
      osc.stop(now + 0.2 + i * 0.22);
    }
    window.setTimeout(() => void ctx.close(), 800);
  } catch {
    // Audio blocked until user gesture - ignore.
  }
}

async function maybeBrowserNotify(alert: DueAlert) {
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      return;
    }
  }
  if (Notification.permission !== "granted") return;
  try {
    window.dispatchEvent(new Event("gg-connect-alerts"));
    const options = { ...brandedNotification(), body: alert.body, tag: `${alert.kind}-${alert.sourceId}` };
    new Notification(alert.title, options);
  } catch {
    // ignore
  }
}

/**
 * Polls every ~45s while the portal is open. Fires phone-style sound +
 * browser notification + in-app toast when an event or lead follow-up is due.
 */
export function ReminderWatcher() {
  const seen = useRef(new Set<string>());
  const [toast, setToast] = useState<DueAlert | null>(null);

  useEffect(() => {
    let cancelled = false;

    let lastStarted = 0;

    const run = async () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastStarted < 25_000) return;
      lastStarted = now;
      const res = await tickRemindersAction();
      if (cancelled || !res.ok) return;

      for (const alert of res.dueForUser) {
        const key = `${alert.kind}:${alert.sourceId}:${alert.at}`;
        if (seen.current.has(key)) continue;
        seen.current.add(key);
        playPhoneStyleRing();
        void maybeBrowserNotify(alert);
        setToast(alert);
      }
    };

    // First check shortly after the page settles so it never competes with the initial render
    // or the user's first click (server actions run one at a time).
    const firstRun = window.setTimeout(() => void run(), 20_000);
    const id = window.setInterval(() => void run(), 45_000);
    const onVis = () => {
      if (document.visibilityState === "visible") void run();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      window.clearTimeout(firstRun);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  if (!toast) return null;

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      className="fixed bottom-4 right-4 z-[80] w-[min(100vw-2rem,22rem)] rounded-2xl border border-amber-300 bg-white p-4 shadow-2xl dark:border-amber-500/40 dark:bg-slate-900"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
          <BellRing className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900 dark:text-white">{toast.title}</p>
          <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">
            {toast.body}
          </p>
          <p className="mt-2 text-[10px] uppercase tracking-wide text-slate-400">
            {toast.kind === "lead_followup"
              ? "Lead follow-up"
              : toast.kind === "admin_calendar"
                ? "Admin calendar"
                : "Company event"} · Asia/Colombo
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss reminder"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          onClick={() => setToast(null)}
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
