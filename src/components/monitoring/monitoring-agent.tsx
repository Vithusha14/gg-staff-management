"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Activity, Check, CheckCircle2, Clock, Download, Hand, Loader2, Monitor, ShieldCheck, X } from "lucide-react";
import { shareLive } from "@/lib/monitoring/live-client";
import {
  DESKTOP_LIVE_MS, HEARTBEAT_MS, IDLE_AFTER_MS, MONITORING_REFRESH_EVENT, agreementPoint, describeDevice, isMonitoredPath, isPrivatePage, monitoringPage,
  type ActivityState, type MonitoringStatus,
} from "@/lib/monitoring/policy";

const PRIVATE_KEY = "gg-monitoring-private";
const SHARE_KEY = "gg-monitoring-share";
const TAB = Math.random().toString(36).slice(2);
const POINT_ICONS: Record<string, typeof Clock> = {
  When: Clock,
  "Work activity": Activity,
  Screen: Monitor,
  Privacy: ShieldCheck,
  "Your choice": Hand,
};

async function call<T>(url: string, body?: unknown) {
  const response = await fetch(url, {
    cache: "no-store",
    ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: string; status?: MonitoringStatus }) | null;
  return { ok: response.ok, code: response.status, data };
}

function currentPage() {
  return monitoringPage(window.location.pathname, window.location.search);
}

function readKey(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as { tab?: string; at: number } | null;
  } catch {
    return null;
  }
}

function sharedElsewhere() {
  const held = readKey(SHARE_KEY);
  return Boolean(held && held.tab !== TAB && Date.now() - held.at < 3 * HEARTBEAT_MS);
}

const holdShare = () => localStorage.setItem(SHARE_KEY, JSON.stringify({ tab: TAB, at: Date.now() }));

function showingPrivate() {
  if (document.visibilityState !== "visible") return false;
  if (isPrivatePage(window.location.pathname)) return true;
  return [...document.querySelectorAll<HTMLInputElement>('input[type="password"]')].some((field) => field.getClientRects().length > 0);
}

function markPrivate(clear = false) {
  const held = readKey(PRIVATE_KEY);
  if (!clear && showingPrivate()) localStorage.setItem(PRIVATE_KEY, JSON.stringify({ tab: TAB, at: Date.now() }));
  else if (held?.tab === TAB) localStorage.removeItem(PRIVATE_KEY);
}

type Share = { stream: MediaStream; video: HTMLVideoElement; timer: number; surface: string; since: number; stopLive: () => void };
type Device = { id: string; computer: string | null; lastSeen: string | null; version?: number | null };

export function MonitoringAgent() {
  const pathname = usePathname();
  const watched = isMonitoredPath(pathname ?? "");
  return watched ? <Agent pathname={pathname} /> : null;
}

function Agent({ pathname }: { pathname: string }) {
  const [status, setStatus] = useState<MonitoringStatus>({ state: "off" });
  const [panel, setPanel] = useState<"none" | "agreement">("none");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [elsewhere, setElsewhere] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [desktopOnline, setDesktopOnline] = useState(false);
  const [devicesReady, setDevicesReady] = useState(false);
  const lastInput = useRef(0);
  const share = useRef<Share | null>(null);
  const latest = useRef<MonitoringStatus>({ state: "off" });
  const applied = useRef(0);
  const stoppedAt = useRef(0);

  const stopSharing = useCallback(() => {
    const current = share.current;
    if (!current) return;
    share.current = null;
    stoppedAt.current = Date.now();
    setElsewhere(false);
    window.clearInterval(current.timer);
    current.stopLive();
    current.stream.getTracks().forEach((track) => track.stop());
    current.video.srcObject = null;
    if (readKey(SHARE_KEY)?.tab === TAB) localStorage.removeItem(SHARE_KEY);
    setSharing(false);
  }, []);

  const apply = useCallback((next: MonitoringStatus, sentAt = Date.now()) => {
    if (!next?.state || sentAt < applied.current) return;
    applied.current = sentAt;
    const before = latest.current;
    latest.current = next;
    setStatus(next);
    // The server knows about sharing from any tab or browser of this person.
    const remote = next.state === "agreed" && Boolean(next.sharing) && !share.current && sentAt > stoppedAt.current + 10_000;
    setElsewhere(!share.current && (sharedElsewhere() || remote));
    const wasRunning = before.state === "agreed" && !before.paused;
    if (next.state === "agreed" && !next.paused && !wasRunning) setSkipped(false);
    if (next.state !== "agreed" || next.paused || !next.settings.screenshotsEnabled) stopSharing();
    if (next.state === "consent") setPanel("agreement");
    else if (next.state === "agreed" && before.state === "consent") setPanel("none");
    else if (next.state === "off") setPanel("none");
  }, [stopSharing]);

  const agreed = status.state === "agreed";
  const running = status.state === "agreed" && !status.paused;

  const beat = useCallback(async () => {
    const page = currentPage();
    if (!page) return;
    if (share.current) holdShare();
    markPrivate();
    const activity: ActivityState =
      document.visibilityState !== "visible" ? "away" : Date.now() - lastInput.current > IDLE_AFTER_MS ? "idle" : "active";
    const size = `${Math.round(window.screen.width)}x${Math.round(window.screen.height)}`;
    const sentAt = Date.now();
    const result = await call<MonitoringStatus>("/api/monitoring/status", {
      activity, page, sharing: Boolean(share.current), screen: /^\d{2,5}x\d{2,5}$/.test(size) ? size : null,
    }).catch(() => null);
    if (result?.ok && result.data) apply(result.data, sentAt);
    else if (result?.code === 403) apply({ state: "off" }, sentAt);
  }, [apply]);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const load = async () => {
      let wait = 5 * 60_000;
      if (latest.current.state !== "agreed") {
        const sentAt = Date.now();
        const result = await call<MonitoringStatus>("/api/monitoring/status").catch(() => null);
        if (!alive) return;
        if (result?.ok && result.data) apply(result.data, sentAt);
        else wait = 20_000;
      }
      timer = window.setTimeout(() => void load(), wait);
    };
    void load();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [apply]);

  useEffect(() => {
    if (!agreed) return;
    lastInput.current = Date.now();
    const touch = () => {
      lastInput.current = Date.now();
    };
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true, capture: true }));
    const visible = () => {
      markPrivate();
      if (document.visibilityState === "visible") {
        touch();
        void beat();
      }
    };
    const refresh = () => void beat();
    const storage = (event: StorageEvent) => {
      if (event.key === SHARE_KEY && !share.current) setElsewhere(sharedElsewhere());
    };
    const hide = () => {
      markPrivate(true);
      stopSharing();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(MONITORING_REFRESH_EVENT, refresh);
    window.addEventListener("storage", storage);
    window.addEventListener("pagehide", hide);
    void beat();
    const timer = window.setInterval(() => void beat(), HEARTBEAT_MS);
    return () => {
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, touch, { capture: true }));
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener(MONITORING_REFRESH_EVENT, refresh);
      window.removeEventListener("storage", storage);
      window.removeEventListener("pagehide", hide);
    };
  }, [agreed, beat, stopSharing]);

  useEffect(() => {
    if (!agreed) return;
    lastInput.current = Date.now();
    markPrivate();
    const timer = window.setTimeout(() => void beat(), 2_000);
    return () => {
      window.clearTimeout(timer);
      markPrivate(true);
    };
  }, [pathname, agreed, beat]);

  useEffect(() => stopSharing, [stopSharing]);

  const waiting = running && status.settings.screenshotsEnabled && !sharing && !elsewhere && !skipped;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void beat();
    }, 8_000);
    return () => window.clearInterval(timer);
  }, [waiting, beat]);

  async function decide() {
    const state = status;
    if (state.state === "off") return;
    setBusy(true);
    setMessage(null);
    const body = { action: "accept" as const, version: state.settings.version, agreement: state.agreement.join("\n\n") };
    const sentAt = Date.now();
    const result = await call<MonitoringStatus>("/api/monitoring/consent", body).catch(() => null);
    setBusy(false);
    setChecked(false);
    if (!result?.ok || !result.data) {
      if (result?.data?.status) apply(result.data.status, sentAt);
      setMessage(result?.data?.error ?? "That could not be saved. Try again.");
      return;
    }
    apply(result.data, sentAt);
    setPanel("none");
  }

  async function withdraw() {
    setBusy(true);
    setMessage(null);
    const sentAt = Date.now();
    const result = await call<MonitoringStatus>("/api/monitoring/consent", { action: "withdraw" }).catch(() => null);
    setBusy(false);
    if (!result?.ok || !result.data) {
      setMessage(result?.data?.error ?? "Your agreement could not be withdrawn. Try again.");
      return;
    }
    apply(result.data, sentAt);
    setPanel("none");
  }

  const wantsDesktop = status.state === "agreed" && status.settings.desktopEnabled;
  const loadDevices = useCallback(async () => {
    const result = await call<{ devices?: Device[] }>("/api/monitoring/desktop/pair").catch(() => null);
    if (result?.ok && result.data?.devices) {
      const devices = result.data.devices;
      setInstalled(devices.some((device) => (device.version ?? 0) >= 4));
      setDesktopOnline(devices.some((device) => Boolean(device.lastSeen && Date.now() - Date.parse(device.lastSeen) < DESKTOP_LIVE_MS)));
    }
    setDevicesReady(true);
  }, []);

  useEffect(() => {
    if (!wantsDesktop) return;
    const timer = window.setTimeout(() => void loadDevices(), 0);
    const poll = window.setInterval(() => void loadDevices(), 15_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(poll);
    };
  }, [wantsDesktop, panel, loadDevices]);

  useEffect(() => {
    if (desktopOnline) stopSharing();
  }, [desktopOnline, stopSharing]);

  async function startShare() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMessage("This browser cannot share the screen.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 8 }, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track) {
        stream.getTracks().forEach((item) => item.stop());
        setMessage("Screen share was not started.");
        return;
      }
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      const stopLive = shareLive(track, video, showingPrivate, (next) => apply(next));
      share.current = { stream, video, timer: 0, surface: "monitor", since: Date.now(), stopLive };
      holdShare();
      setSharing(true);
      setSkipped(false);
      track.addEventListener("ended", () => stopSharing());
      void beat();
    } catch {
      setMessage("Screen share was not started. Choose the whole screen, then Share.");
    } finally {
      setBusy(false);
    }
  }

  const [setupClosed, setSetupClosed] = useState(false);

  async function downloadDesktop() {
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/monitoring/desktop/pair", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as { error?: string } | null;
      setMessage(data?.error ?? "GG Work Monitor could not be downloaded. Try again.");
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = "GG-Work-Monitor.zip";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setMessage("Extract the zip, then double-click Install GG Work Monitor. Choose Yes when the setup window asks.");
    void loadDevices();
  }

  if (status.state === "off") return null;
  const { settings } = status;
  const windows = describeDevice(navigator.userAgent).os === "Windows";
  const needsInstall = status.state === "agreed" && settings.desktopEnabled && windows && devicesReady && !installed;
  const needsShare = running && settings.screenshotsEnabled && installed && devicesReady && !desktopOnline && !sharing && !elsewhere;
  const primary = "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white shadow-sm shadow-[var(--accent)]/30 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none";
  const secondary = "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50";
  const overlay = "fixed inset-0 flex items-end justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:items-center sm:p-4";
  const dialog = "flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] shadow-2xl";

  return (
    <>
      {status.state === "consent" || needsInstall || needsShare ? (
        <button
          type="button"
          aria-expanded={panel !== "none" || (needsInstall && !setupClosed)}
          onClick={() => {
            setMessage(null);
            setChecked(false);
            if (panel !== "none" || ((needsInstall || needsShare) && !setupClosed)) {
              setSetupClosed(true);
              setPanel("none");
            } else if (status.state === "consent") setPanel("agreement");
          }}
          className="fixed bottom-3 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-lg transition hover:border-[var(--accent)] md:left-auto md:right-3 md:translate-x-0"
        >
          <span className="size-2 rounded-full bg-amber-500" />
          {status.state === "consent" ? "Monitoring agreement" : needsShare ? "Share screen for live view" : "Install GG Work Monitor"}
        </button>
      ) : (
        <button type="button" onClick={() => setPanel("agreement")} className="fixed bottom-3 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-lg md:left-auto md:right-3 md:translate-x-0">
          <span className={`size-2 rounded-full ${running ? "bg-emerald-500" : "bg-slate-400"}`} />
          {running ? "Monitoring on" : "Monitoring paused"}
        </button>
      )}

      {needsShare && !setupClosed ? (
        <section aria-label="Share screen for live view" className="fixed bottom-14 left-1/2 z-50 max-h-[80vh] w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 space-y-3.5 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-2xl md:left-auto md:right-3 md:translate-x-0">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Live view stopped</h3>
              <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">GG Work Monitor is already installed, but it stopped sending the screen. Share this screen so an admin can watch. You do not need to download or install it again.</p>
            </div>
            <button type="button" aria-label="Close share panel" onClick={() => { setSetupClosed(true); setPanel("none"); }} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"><X className="size-4" /></button>
          </header>
          <button type="button" disabled={busy} onClick={() => void startShare()} className={`${primary} w-full`}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Monitor className="size-4" />} Share screen</button>
          {message ? <p role="status" className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">{message}</p> : null}
        </section>
      ) : null}

      {needsInstall && !setupClosed && status.state === "agreed" ? (
        <section aria-label="Install GG Work Monitor" className="fixed bottom-14 left-1/2 z-50 max-h-[80vh] w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 space-y-3.5 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-2xl md:left-auto md:right-3 md:translate-x-0">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">GG Work Monitor</h3>
              <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">Download and install the updated monitor. Extract the zip, run Install GG Work Monitor, and choose Yes. After that, the full Windows screen, apps and browser tabs are recorded until you check out, even if the browser is closed or you log out.</p>
            </div>
            <button type="button" aria-label="Close install panel" onClick={() => { setSetupClosed(true); setPanel("none"); }} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"><X className="size-4" /></button>
          </header>
          <button type="button" disabled={busy} onClick={() => void downloadDesktop()} className={`${secondary} w-full`}><Download className="size-4" /> Download for Windows</button>
          {message ? <p role="status" className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">{message}</p> : null}
        </section>
      ) : null}

      {panel === "agreement" ? (
        <div className={`${overlay} z-[85]`}>
          <div role="dialog" aria-modal="true" aria-labelledby="monitoring-agreement-title" className={`${dialog} max-w-lg`}>
            <header className="flex shrink-0 items-center gap-3.5 border-b border-[var(--border)] bg-gradient-to-r from-[var(--accent)]/12 via-[var(--accent)]/5 to-transparent px-5 py-4 sm:px-6">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-white shadow-md shadow-[var(--accent)]/30"><ShieldCheck className="size-5" /></span>
              <div className="min-w-0">
                <h2 id="monitoring-agreement-title" className="text-base font-bold text-[var(--text-primary)] sm:text-lg">Work monitoring agreement</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {status.state === "agreed" ? `Accepted ${new Date(status.acceptedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : "Please review this before you start work."}
                </p>
              </div>
            </header>
            <ul className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 py-4 sm:px-6">
              {status.agreement.map((line) => {
                const point = agreementPoint(line);
                const Icon = POINT_ICONS[point.title] ?? CheckCircle2;
                return (
                  <li key={line} className="flex gap-3.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/10 text-[var(--accent)]"><Icon className="size-4" aria-hidden /></span>
                    <div className="min-w-0">
                      {point.title ? <p className="text-sm font-semibold text-[var(--text-primary)]">{point.title}</p> : null}
                      <p className="mt-0.5 text-[13px] leading-5 text-[var(--text-secondary)]">{point.text}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <footer className="shrink-0 space-y-3 border-t border-[var(--border)] bg-[var(--bg-surface)] px-5 py-4 sm:px-6">
              {message ? <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300">{message}</p> : null}
              {status.state === "consent" ? (
                <>
                  <label className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-sm font-medium text-[var(--text-primary)] transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)] ${checked ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-[var(--border)] bg-[var(--bg-card)] hover:border-[var(--accent)]/60"}`}>
                    <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} className="sr-only" />
                    <span aria-hidden className={`flex size-5 shrink-0 items-center justify-center rounded-md border transition ${checked ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--text-muted)]"}`}>
                      {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
                    </span>
                    I have read and agree to this work monitoring.
                  </label>
                  <button type="button" disabled={!checked || busy} onClick={() => void decide()} className={`${primary} w-full`}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Agree</button>
                  <button type="button" disabled={busy} onClick={() => setPanel("none")} className={`${secondary} w-full`}>Not now</button>
                </>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button type="button" disabled={busy} onClick={() => void withdraw()} className={`${secondary} w-full`}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Withdraw agreement</button>
                  <button type="button" disabled={busy} onClick={() => setPanel("none")} className={`${secondary} w-full`}>Close</button>
                </div>
              )}
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}
