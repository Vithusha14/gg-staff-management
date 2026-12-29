"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { CheckCircle2, Download, Eye, FileText, Loader2, MonitorUp, PauseCircle, X } from "lucide-react";
import { useMailConfirm } from "@/components/comms/mail-confirm";
import { shareLive, snapshot } from "@/lib/monitoring/live-client";
import {
  HEARTBEAT_MS, IDLE_AFTER_MS, MONITORING_REFRESH_EVENT, describeDevice, isMonitoredPath, isPrivatePage, monitoringPage, withinWorkHours,
  type ActivityState, type MonitoringStatus,
} from "@/lib/monitoring/policy";

const PRIVATE_KEY = "gg-monitoring-private";
const SHARE_KEY = "gg-monitoring-share";
const SHOT_KEY = "gg-monitoring-last-shot";
const TAB = Math.random().toString(36).slice(2);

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

function privateOnScreen() {
  if (showingPrivate()) return true;
  const held = readKey(PRIVATE_KEY);
  return Boolean(held && held.tab !== TAB && Date.now() - held.at < HEARTBEAT_MS * 2 + 5_000);
}

function canShare() {
  return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia) && describeDevice(navigator.userAgent).deviceType === "desktop";
}

function askForScreen() {
  return navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "monitor", frameRate: { ideal: 2, max: 3 } }, audio: false });
}

type Share = { stream: MediaStream; video: HTMLVideoElement; timer: number; surface: string; since: number; stopLive: () => void };
type Device = { id: string; computer: string | null; lastSeen: string | null };

export function MonitoringAgent() {
  const pathname = usePathname();
  const watched = isMonitoredPath(pathname ?? "");
  return watched ? <Agent pathname={pathname} /> : null;
}

function Agent({ pathname }: { pathname: string }) {
  const [status, setStatus] = useState<MonitoringStatus>({ state: "off" });
  const [panel, setPanel] = useState<"none" | "agreement" | "details">("none");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [elsewhere, setElsewhere] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [asking, setAsking] = useState(false);
  const [connected, setConnected] = useState<Device | null>(null);
  const [confirm, confirmDialog] = useMailConfirm();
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
    if (next.state === "consent") {
      const key = `gg-monitoring-later-${next.userId}-${next.settings.version}`;
      if (!sessionStorage.getItem(key)) setPanel("agreement");
    } else if (next.state === "agreed" && before.state === "consent") {
      setPanel("none");
    } else if (next.state === "off") setPanel("none");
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

  async function shoot() {
    const current = share.current;
    const state = latest.current;
    if (!current || state.state !== "agreed" || state.paused) return;
    const key = `${SHOT_KEY}-${state.userId}`;
    const last = Number(localStorage.getItem(key) ?? 0);
    if (Date.now() - last < state.settings.screenshotMinutes * 60_000 - 5_000) return;
    if (privateOnScreen()) return;
    // Give other portal tabs a moment to close their share prompt.
    if (Date.now() - current.since < 10_000) return;
    const visiblePage = document.visibilityState === "visible" ? currentPage() : null;
    localStorage.setItem(key, String(Date.now()));
    const blob = await snapshot(current.video, 1280, 0.6).catch(() => null);
    if (!blob || share.current !== current || privateOnScreen()) {
      localStorage.setItem(key, String(last));
      return;
    }
    const params = new URLSearchParams({ surface: current.surface, ...(visiblePage ? { page: visiblePage } : {}) });
    const sentAt = Date.now();
    const response = await fetch(`/api/monitoring/screenshot?${params}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { saved?: boolean; status?: MonitoringStatus } | null;
    if (data?.status) apply(data.status, sentAt);
    if (!response?.ok) localStorage.setItem(key, String(Date.now() - state.settings.screenshotMinutes * 60_000 + 60_000));
    setMessage(response?.ok ? null : "The last screenshot could not be saved. It will be tried again.");
  }

  async function attach(stream: MediaStream) {
    const track = stream.getVideoTracks()[0];
    const state = latest.current;
    if (!track || track.readyState !== "live" || share.current || state.state !== "agreed" || state.paused || !state.settings.screenshotsEnabled) {
      stream.getTracks().forEach((item) => item.stop());
      return;
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    if (share.current || latest.current.state !== "agreed" || latest.current.paused || track.readyState !== "live") {
      stream.getTracks().forEach((item) => item.stop());
      return;
    }
    const surface = track.getSettings().displaySurface ?? "unknown";
    const current: Share = {
      stream,
      video,
      since: Date.now(),
      surface: ["monitor", "window", "browser"].includes(surface) ? surface : "unknown",
      timer: window.setInterval(() => void shoot(), 15_000),
      stopLive: shareLive(track, video, privateOnScreen, (next) => apply(next)),
    };
    share.current = current;
    track.addEventListener("ended", () => {
      if (share.current !== current) return;
      stopSharing();
      setSkipped(false);
      void beat();
    });
    holdShare();
    setSharing(true);
    setSkipped(false);
    setMessage(surface === "monitor" || surface === "unknown" ? null : "Only part of your screen is shared. Stop and choose Entire screen to share the whole screen.");
    void beat();
    window.setTimeout(() => void shoot(), 10_500);
  }

  async function startSharing() {
    if (asking || share.current) return;
    setMessage(null);
    if (!canShare()) {
      setMessage("This device can't share its screen. Portal activity is still recorded.");
      return;
    }
    if (sharedElsewhere() || elsewhere) {
      setElsewhere(true);
      setMessage("Your screen is already being shared from another portal tab.");
      return;
    }
    setAsking(true);
    try {
      await attach(await askForScreen());
    } catch {
      setMessage("Screen sharing was not started.");
    } finally {
      setAsking(false);
    }
  }

  async function decide(action: "accept" | "withdraw") {
    const state = status;
    if (state.state === "off") return;
    setBusy(true);
    setMessage(null);
    // Ask for the screen in the same click, which browsers require.
    const pending = action === "accept" && state.settings.screenshotsEnabled && withinWorkHours(state.settings) && canShare() && !sharedElsewhere()
      ? askForScreen().catch(() => null)
      : Promise.resolve(null);
    const body = action === "accept" ? { action, version: state.settings.version, agreement: state.agreement.join("\n\n") } : { action };
    const sentAt = Date.now();
    const result = await call<MonitoringStatus>("/api/monitoring/consent", body).catch(() => null);
    const stream = await pending;
    setBusy(false);
    setChecked(false);
    if (!result?.ok || !result.data) {
      stream?.getTracks().forEach((track) => track.stop());
      if (result?.data?.status) apply(result.data.status, sentAt);
      setMessage(result?.data?.error ?? "That could not be saved. Try again.");
      return;
    }
    if (action === "withdraw") sessionStorage.setItem(`gg-monitoring-later-${state.userId}-${state.settings.version}`, "1");
    apply(result.data, sentAt);
    setPanel("none");
    if (stream) await attach(stream);
  }

  function later() {
    if (status.state === "consent") sessionStorage.setItem(`gg-monitoring-later-${status.userId}-${status.settings.version}`, "1");
    setPanel("none");
  }

  async function withdraw() {
    const ok = await confirm({
      title: "Withdraw this agreement?",
      message: "Monitoring will stop now. Records already collected are kept until an admin deletes them.",
      confirmLabel: "Withdraw",
      icon: PauseCircle,
      danger: true,
    });
    if (ok) await decide("withdraw");
  }

  const wantsDesktop = status.state === "agreed" && status.settings.desktopEnabled;
  const loadDevices = useCallback(async () => {
    const result = await call<{ devices?: Device[] }>("/api/monitoring/desktop/pair").catch(() => null);
    if (result?.ok && result.data?.devices) setConnected(result.data.devices.find((device) => device.lastSeen && Date.parse(device.lastSeen) > Date.now() - 5 * 60_000) ?? null);
  }, []);

  useEffect(() => {
    if (!wantsDesktop) return;
    const timer = window.setTimeout(() => void loadDevices(), 0);
    return () => window.clearTimeout(timer);
  }, [wantsDesktop, panel, loadDevices]);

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
    setMessage("Extract the download and run Install GG Work Monitor.");
    void loadDevices();
  }

  if (status.state === "off") return null;
  const { settings } = status;
  const shareable = settings.screenshotsEnabled && canShare();
  const covered = sharing || elsewhere;
  const prompt = running && shareable && !covered && !skipped && !busy && panel !== "agreement";
  const windows = describeDevice(navigator.userAgent).os === "Windows";
  const primary = "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-50";
  const secondary = "inline-flex h-10 items-center justify-center rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]";

  return (
    <>
      {confirmDialog}
      <button
        type="button"
        aria-expanded={panel !== "none"}
        onClick={() => {
          setMessage(null);
          setChecked(false);
          setPanel(panel === "none" ? (status.state === "consent" ? "agreement" : "details") : "none");
        }}
        className="fixed bottom-3 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] shadow-lg md:left-auto md:right-3 md:translate-x-0"
      >
        <span className={`size-2 rounded-full ${status.state === "consent" || (running && shareable && !covered) ? "bg-amber-500" : running ? "bg-emerald-500" : "bg-slate-400"}`} />
        {status.state === "consent" ? "Monitoring agreement" : running ? (covered ? "Monitoring on · Screen shared" : shareable ? "Monitoring on · Screen not shared" : "Monitoring on") : "Monitoring paused"}
      </button>

      {prompt ? (
        <div className="fixed inset-0 z-[84] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="monitoring-share-title" className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 shadow-2xl">
            <span className="flex size-11 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]"><MonitorUp className="size-5" /></span>
            <div>
              <h2 id="monitoring-share-title" className="text-base font-bold text-[var(--text-primary)]">Share your screen to start work</h2>
              <p className="mt-1.5 text-sm leading-5 text-[var(--text-secondary)]">
                Choose <strong>Entire screen</strong> when your browser asks. Your screen stays shared until you check out. Keep this portal tab open while you work.
              </p>
            </div>
            {message ? <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{message}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setSkipped(true); setMessage(null); }} className={secondary}>Not now</button>
              <button type="button" autoFocus disabled={asking} onClick={() => void startSharing()} className={primary}>{asking ? <Loader2 className="size-4 animate-spin" /> : <MonitorUp className="size-4" />} Share screen</button>
            </div>
            <button type="button" onClick={() => setPanel("agreement")} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]"><FileText className="size-3.5" /> View agreement</button>
          </div>
        </div>
      ) : null}

      {panel === "details" && status.state === "agreed" && !prompt ? (
        <section aria-label="Work monitoring" className="fixed bottom-14 left-1/2 z-50 max-h-[80vh] w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 space-y-3 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-2xl md:left-auto md:right-3 md:translate-x-0">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Work monitoring</h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{status.paused ?? "Your work activity is being monitored for admins."}</p>
            </div>
            <button type="button" aria-label="Close monitoring panel" onClick={() => setPanel("none")} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"><X className="size-4" /></button>
          </header>
          {settings.screenshotsEnabled && !status.paused ? (
            sharing ? (
              <div className="space-y-2">
                <p className="flex items-start gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="size-4 shrink-0" /> Your screen is shared with admins until you check out.</p>
                <button type="button" onClick={() => { stopSharing(); setSkipped(true); void beat(); }} className={`${secondary} w-full`}>Stop sharing screen</button>
              </div>
            ) : elsewhere ? (
              <p className="flex items-start gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="size-4 shrink-0" /> Your screen is shared from another portal tab.</p>
            ) : shareable ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--text-secondary)]">Choose <strong>Entire screen</strong> when your browser asks. Admins can view your shared screen live, and a screenshot is saved every {settings.screenshotMinutes} minutes.</p>
                <button type="button" disabled={asking} onClick={() => void startSharing()} className={`${primary} w-full`}><MonitorUp className="size-4" /> Share screen for monitoring</button>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Screen sharing is available on a computer.</p>
            )
          ) : null}
          {settings.desktopEnabled && windows ? (
            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <p className="text-xs font-semibold text-[var(--text-primary)]">GG Work Monitor</p>
              {connected ? (
                <p className="flex items-start gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="size-4 shrink-0" /> Connected{connected.computer ? ` on ${connected.computer}` : ""}.</p>
              ) : (
                <p className="text-xs text-[var(--text-secondary)]">Install this on your work computer to record the apps and browser tabs you use during work.</p>
              )}
              <button type="button" disabled={busy} onClick={() => void downloadDesktop()} className={`${secondary} inline-flex w-full gap-2`}><Download className="size-4" /> {connected ? "Download again" : "Download for Windows"}</button>
            </div>
          ) : null}
          {message ? <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{message}</p> : null}
          <button type="button" onClick={() => setPanel("agreement")} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]"><FileText className="size-3.5" /> View agreement</button>
        </section>
      ) : null}

      {panel === "agreement" ? (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="monitoring-agreement-title" className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-2xl">
            <header className="flex items-center gap-3 border-b border-[var(--border)] p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)]"><Eye className="size-5" /></span>
              <div>
                <h2 id="monitoring-agreement-title" className="text-base font-bold text-[var(--text-primary)]">Work monitoring agreement</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {status.state === "agreed" ? `Accepted ${new Date(status.acceptedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : "Please read this before you start work."}
                </p>
              </div>
            </header>
            <ul className="space-y-2.5 overflow-y-auto p-5 text-sm leading-5 text-[var(--text-secondary)]">
              {status.agreement.map((line) => (
                <li key={line} className="flex gap-2.5"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-[var(--accent)]" />{line}</li>
              ))}
            </ul>
            <footer className="space-y-3 border-t border-[var(--border)] p-5">
              {message ? <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-300">{message}</p> : null}
              {status.state === "consent" ? (
                <>
                  <label className="flex items-start gap-2 text-sm font-medium text-[var(--text-primary)]">
                    <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
                    I have read and agree to this work monitoring.
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" disabled={busy} onClick={later} className={secondary}>Not now</button>
                    <button type="button" disabled={!checked || busy} onClick={() => void decide("accept")} className={primary}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} {settings.screenshotsEnabled && canShare() ? "Agree and share" : "Agree"}</button>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={busy} onClick={() => void withdraw()} className="inline-flex h-10 items-center justify-center rounded-xl border border-rose-500/40 px-4 text-sm font-semibold text-rose-600 dark:text-rose-300">Withdraw</button>
                  <button type="button" onClick={() => setPanel("details")} className={secondary}>Close</button>
                </div>
              )}
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}
