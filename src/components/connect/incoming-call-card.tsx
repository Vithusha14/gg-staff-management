"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { Bell, BellOff, Phone, PhoneOff, Users, Video } from "lucide-react";
import { incomingCallLabel, incomingCallTitle, requestCallAlerts, stopRingtone, unlockCallSound, useCallAlertsPending } from "@/lib/connect/ringtone";

const noopSubscribe = () => () => undefined;

export function IncomingCallCard({
  name,
  kind,
  soundOn,
  when,
  acceptLabel,
  onAccept,
  onDecline,
}: {
  name: string;
  kind: "audio" | "video" | "meeting";
  soundOn: boolean;
  when?: string;
  acceptLabel: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const alertsPending = useCallAlertsPending();
  const title = incomingCallTitle(kind, name);
  const Icon = kind === "video" ? Video : kind === "meeting" ? Users : Phone;

  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      if (document.title === title) document.title = previous;
    };
  }, [title]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-sm sm:items-center"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      onPointerDown={() => {
        if (soundOn) unlockCallSound();
      }}
    >
      <div className="relative max-h-full w-full max-w-sm overflow-y-auto overflow-x-hidden rounded-[2rem] border border-sky-400/20 bg-[#07101f] text-center text-white shadow-[0_24px_80px_rgba(2,8,23,0.6)]">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,rgba(14,165,233,0.28),transparent_70%)]" />
        <div className="relative overflow-hidden px-6 pb-5 pt-5">
          <Image
            src="/brand/gg-logo-dark.png"
            alt="Global Guidance Education Consultancy"
            width={1024}
            height={436}
            sizes="180px"
            loading="eager"
            className="mx-auto h-auto w-40 [@media(max-height:640px)]:w-32"
          />

          <div className="mx-auto mt-4 h-px w-full bg-gradient-to-r from-transparent via-sky-400/30 to-transparent" />

          <span className="relative mx-auto mt-5 flex size-28 [@media(max-height:640px)]:mt-3 items-center justify-center">
            <span className="absolute inset-4 animate-ping rounded-full bg-sky-400/25 motion-reduce:animate-none" />
            <span className="absolute inset-1 rounded-full border border-sky-400/30" />
            <span className="relative flex size-22 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-2xl font-bold shadow-lg shadow-sky-900/50">
              {initials(name)}
            </span>
            <span className="absolute bottom-1 right-1 flex size-8 items-center justify-center rounded-full border-2 border-[#07101f] bg-emerald-500">
              <Icon className="size-4" aria-hidden />
            </span>
          </span>

          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300">{incomingCallLabel(kind)}</p>
          <h2 className="mt-1.5 break-words text-2xl font-bold leading-8">{name}</h2>
          {when ? <p className="mt-1 text-xs text-slate-400">{when}</p> : null}

          <div className="mt-6 flex [@media(max-height:640px)]:mt-4 items-start justify-center gap-12">
            <button type="button" onClick={() => { stopRingtone(); onDecline(); }} className="group flex flex-col items-center gap-2 text-xs font-semibold text-slate-200 outline-none">
              <span className="flex size-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-900/40 transition group-hover:bg-rose-500 group-focus-visible:ring-2 group-focus-visible:ring-white group-active:scale-95">
                <PhoneOff className="size-6" aria-hidden />
              </span>
              Decline
            </button>
            <button type="button" onClick={() => { stopRingtone(); onAccept(); }} className="group flex flex-col items-center gap-2 text-xs font-semibold text-slate-200 outline-none">
              <span className="flex size-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-900/40 transition group-hover:bg-emerald-500 group-focus-visible:ring-2 group-focus-visible:ring-white group-active:scale-95">
                {kind === "video" ? <Video className="size-6" aria-hidden /> : <Phone className="size-6" aria-hidden />}
              </span>
              {acceptLabel}
            </button>
          </div>

          <p className="mt-5 inline-flex items-center gap-1.5 text-[11px] text-slate-400">
            {soundOn ? <Bell className="size-3" aria-hidden /> : <BellOff className="size-3" aria-hidden />}
            {soundOn ? "Ringing until you answer or decline" : "Call sound is off"}
          </p>
          {alertsPending ? (
            <div>
              <button type="button" onClick={requestCallAlerts} className="mt-3 text-xs font-semibold text-sky-300 underline-offset-2 hover:underline">
                Allow browser notifications for calls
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
