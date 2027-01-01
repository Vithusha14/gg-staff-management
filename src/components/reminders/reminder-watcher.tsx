"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, X } from "lucide-react";
import { playAlertSound, showPortalBrowserAlert } from "@/lib/alerts/client";
import type { PendingAlerts, PortalAlert } from "@/lib/alerts/types";
import { alertWorker, armCallAlerts } from "@/lib/connect/ringtone";

const SEEN_KEY = "gg-portal-alerts-seen";
const POLL_MS = 15_000;

function readSeen() {
  try {
    const raw = window.sessionStorage.getItem(SEEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set<string>();
  }
}

function writeSeen(seen: Set<string>) {
  try {
    window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-200)));
  } catch {
    // Alerts still work for this page if storage is blocked.
  }
}

export function ReminderWatcher() {
  const router = useRouter();
  const seen = useRef<Set<string>>(new Set());
  const primed = useRef(false);
  const [alerts, setAlerts] = useState<PortalAlert[]>([]);

  useEffect(() => {
    seen.current = readSeen();
    let cancelled = false;
    let busy = false;

    const present = (alert: PortalAlert) => {
      const hidden = document.visibilityState !== "visible" || !document.hasFocus();
      if (hidden) void showPortalBrowserAlert(alert.title, alert.body, alert.id, alert.href);
      setAlerts((current) => (current.some((item) => item.id === alert.id) ? current : [alert, ...current]));
      window.dispatchEvent(new Event("gg-notifications-changed"));
    };

    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        const response = await fetch("/api/alerts/pending", { cache: "no-store", credentials: "same-origin" });
        if (!response.ok || cancelled) return;
        const payload = (await response.json()) as PendingAlerts;
        if (!primed.current) {
          for (const item of payload.notifications) seen.current.add(item.id);
          primed.current = true;
          writeSeen(seen.current);
        }
        const fresh = [...payload.reminders, ...payload.notifications].filter((item) => !seen.current.has(item.id));
        if (fresh.length) playAlertSound();
        for (const alert of fresh) {
          seen.current.add(alert.id);
          present(alert);
        }
        if (fresh.length) writeSeen(seen.current);
      } catch {
        // The next poll tries again.
      } finally {
        busy = false;
      }
    };

    void alertWorker();
    const stopAsking = armCallAlerts();
    const first = window.setTimeout(() => void run(), 4000);
    const timer = window.setInterval(() => void run(), POLL_MS);
    const wake = () => void run();
    const open = (event: MessageEvent<{ type?: string; href?: string }>) => {
      if (event.data?.type !== "gg-portal-alert-open" || !event.data.href) return;
      router.push(event.data.href);
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    navigator.serviceWorker?.addEventListener("message", open);

    return () => {
      cancelled = true;
      stopAsking();
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      navigator.serviceWorker?.removeEventListener("message", open);
    };
  }, [router]);

  const dismiss = (id: string) => {
    setAlerts((current) => current.filter((item) => item.id !== id));
  };

  const visible = alerts.slice(0, 2);
  if (!visible.length) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-[70] flex w-[min(100vw-2rem,24rem)] flex-col-reverse gap-2">
      {visible.map((alert) => (
        <div
          key={alert.id}
          role="alertdialog"
          aria-live="assertive"
          className="pointer-events-auto rounded-2xl border border-amber-300 bg-white p-4 shadow-2xl dark:border-amber-500/40 dark:bg-slate-900"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
              <BellRing className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                {alert.kind === "reminder" ? "Reminder" : "Notification"} · {alert.label}
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{alert.title}</p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">{alert.body}</p>
              <div className="mt-3 flex gap-2">
                {alert.href ? (
                  <button
                    type="button"
                    className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    onClick={() => {
                      dismiss(alert.id);
                      router.push(alert.href!);
                    }}
                  >
                    View
                  </button>
                ) : null}
                <button
                  type="button"
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  onClick={() => dismiss(alert.id)}
                >
                  Dismiss
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss alert"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              onClick={() => dismiss(alert.id)}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
