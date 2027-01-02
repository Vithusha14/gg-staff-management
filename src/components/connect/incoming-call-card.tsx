"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff, Phone, PhoneOff, Users, Video } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { RING_TIMEOUT_MS } from "@/lib/connect/call-session";
import { incomingCallLabel, incomingCallTitle, requestCallAlerts, stopRingtone, unlockCallSound, useCallAlertsPending, useRingtoneBlocked } from "@/lib/connect/ringtone";

const noopSubscribe = () => () => undefined;

export function IncomingCallCard({
  name,
  kind,
  soundOn,
  createdAt,
  when,
  acceptLabel,
  onAccept,
  onDecline,
}: {
  name: string;
  kind: "audio" | "video" | "meeting";
  soundOn: boolean;
  createdAt?: string;
  when?: string;
  acceptLabel: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const alertsPending = useCallAlertsPending();
  const soundBlocked = useRingtoneBlocked();
  const title = incomingCallTitle(kind, name);
  const Icon = kind === "video" ? Video : kind === "meeting" ? Users : Phone;
  const [now, setNow] = useState(() => Date.now());
  const started = createdAt ? new Date(createdAt).getTime() : now;
  const limit = RING_TIMEOUT_MS[kind === "meeting" ? "meeting" : "call"];
  const secondsLeft = Math.max(0, Math.ceil((limit - (now - (Number.isNaN(started) ? now : started))) / 1000));

  useEffect(() => {
    const previous = document.title;
    let flash = false;
    const paint = () => {
      flash = !flash;
      document.title = flash ? `Incoming call · ${name}` : title;
    };
    paint();
    const timer = window.setInterval(() => {
      paint();
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
      document.title = previous;
    };
  }, [name, title]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/70 p-4 backdrop-blur-sm sm:items-center"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      onPointerDown={() => {
        if (soundOn) unlockCallSound();
      }}
    >
      <div className="relative max-h-full w-full max-w-sm overflow-y-auto overflow-x-hidden rounded-[2rem] border border-[var(--border)] bg-[var(--bg-card)] text-center text-[var(--text-primary)] shadow-[0_24px_80px_rgba(15,23,42,0.35)]">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,rgba(14,165,233,0.22),transparent_70%)]" />
        <div className="relative overflow-hidden px-6 pb-5 pt-5">
          <BrandLogo eager sizes="180px" className="mx-auto w-40 [@media(max-height:640px)]:w-32" />

          <div className="mx-auto mt-4 h-px w-full bg-gradient-to-r from-transparent via-[var(--accent)]/40 to-transparent" />

          <span className="relative mx-auto mt-5 flex size-28 [@media(max-height:640px)]:mt-3 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-sky-400/30 motion-reduce:animate-none" />
            <span className="absolute inset-3 animate-pulse rounded-full bg-sky-400/20 motion-reduce:animate-none" />
            <span className="absolute inset-1 rounded-full border border-sky-400/40" />
            <span className="relative flex size-22 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-2xl font-bold text-white shadow-lg shadow-sky-500/25">
              {initials(name)}
            </span>
            <span className="absolute bottom-1 right-1 flex size-8 items-center justify-center rounded-full border-2 border-[var(--bg-card)] bg-emerald-500 text-white">
              <Icon className="size-4" aria-hidden />
            </span>
          </span>

          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">{incomingCallLabel(kind)}</p>
          <h2 className="mt-1.5 break-words text-2xl font-bold leading-8">{name}</h2>
          {when ? <p className="mt-1 text-xs text-[var(--text-muted)]">{when}</p> : null}
          <p className="mt-2 text-sm font-semibold text-[var(--text-secondary)]">Rings for {secondsLeft} more seconds</p>

          <div className="mt-6 flex [@media(max-height:640px)]:mt-4 items-start justify-center gap-12">
            <button type="button" onClick={() => { stopRingtone(); onDecline(); }} className="group flex flex-col items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] outline-none">
              <span className="flex size-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-500/25 transition group-hover:bg-rose-500 group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)] group-active:scale-95">
                <PhoneOff className="size-6" aria-hidden />
              </span>
              Decline
            </button>
            <button type="button" onClick={() => { stopRingtone(); onAccept(); }} className="group flex flex-col items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] outline-none">
              <span className="flex size-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-500/25 transition group-hover:bg-emerald-500 group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)] group-active:scale-95">
                {kind === "video" ? <Video className="size-6" aria-hidden /> : <Phone className="size-6" aria-hidden />}
              </span>
              {acceptLabel}
            </button>
          </div>

          <p className="mt-5 inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            {soundOn ? <Bell className="size-3" aria-hidden /> : <BellOff className="size-3" aria-hidden />}
            {!soundOn ? "Call sound is off" : soundBlocked ? "Tap this alert to play the ringtone" : "Ringing until you answer or decline"}
          </p>
          {alertsPending ? (
            <div>
              <button type="button" onClick={requestCallAlerts} className="mt-3 text-xs font-semibold text-[var(--accent)] underline-offset-2 hover:underline">
                Allow notifications so this call can ring in another tab or app
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter((part) => /^[\p{L}\p{N}]/u.test(part)).slice(0, 2);
  const letters = parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
  return letters || "?";
}
