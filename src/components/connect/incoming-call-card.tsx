"use client";

import { Phone, PhoneOff, Video } from "lucide-react";
import { startRingtone, unlockCallSound } from "@/lib/connect/ringtone";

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
  const label = kind === "video" ? "Incoming video call" : kind === "meeting" ? "Incoming meeting" : "Incoming audio call";
  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-4 sm:items-center"
      role="alertdialog"
      aria-label={label}
      onPointerDown={() => {
        unlockCallSound();
        if (soundOn) startRingtone();
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-[#07101f] px-6 py-7 text-center text-white shadow-2xl">
        <span className="relative mx-auto flex size-24 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-sky-400/30" />
          <span className="relative flex size-20 items-center justify-center rounded-full bg-sky-500 text-2xl font-bold">
            {initials(name)}
          </span>
        </span>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-sky-200">{label}</p>
        <h2 className="mt-2 text-2xl font-bold">{name}</h2>
        {when ? <p className="mt-1 text-sm text-sky-100">Incoming · {when}</p> : null}
        <p className="mt-2 text-sm text-slate-300">
          {soundOn ? "Call sound is on, so this rings until you answer or decline." : "Call sound is off. Turn it on in GG Connect if you want a ringtone."}
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button type="button" onClick={onDecline} className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-4 py-2.5 text-sm font-semibold">
            <PhoneOff className="size-4" /> Decline
          </button>
          <button type="button" onClick={onAccept} className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold">
            {kind === "video" ? <Video className="size-4" /> : <Phone className="size-4" />} {acceptLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const letters = parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
  return letters || "?";
}
