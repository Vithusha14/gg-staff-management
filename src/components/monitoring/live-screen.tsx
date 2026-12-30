"use client";

import { useEffect, useRef, useState } from "react";
import { EyeOff, Loader2, Maximize2, MonitorOff, Radio, Square } from "lucide-react";
import { gathered, liveCall } from "@/lib/monitoring/live-client";

type Phase = "idle" | "connecting" | "live" | "ended";

const starting = new Map<string, Promise<unknown>>();

export function LiveScreen({ userId, name, available, reason, lastShot, lastShotTime, compact = false }: {
  userId: string; name: string; available: boolean; reason: string | null; lastShot: string | null; lastShotTime: string | null; compact?: boolean;
}) {
  const [session, setSession] = useState(available ? 1 : 0);
  const [wasAvailable, setWasAvailable] = useState(available);
  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [frameImage, setFrameImage] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  // Start watching as soon as the screen becomes available, unless the admin stopped it.
  if (available !== wasAvailable) {
    setWasAvailable(available);
    if (available && !paused && (session === 0 || phase === "ended")) {
      setSession((value) => value + 1);
      setPhase("idle");
    }
  }

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let id: string | null = null;
    let peer: RTCPeerConnection | null = null;
    let timer = 0;
    let live = false;
    let relay = true;
    let misses = 0;
    let started = Date.now();
    const element = video.current;

    const dropPeer = () => {
      const old = peer;
      peer = null;
      old?.close();
      if (element) element.srcObject = null;
    };
    const close = () => {
      window.clearTimeout(timer);
      dropPeer();
      if (id) void liveCall({ action: "stop", id }, true);
      id = null;
    };
    const end = (text: string) => {
      if (cancelled) return;
      cancelled = true;
      close();
      setPhase("ended");
      setHidden(false);
      setFrameImage(null);
      setMessage(text);
    };
    const fallBack = () => {
      if (cancelled || relay) return;
      relay = true;
      live = false;
      started = Date.now();
      dropPeer();
      setPhase("connecting");
    };

    async function answer(offer: string, iceServers: RTCIceServer[]) {
      const next = new RTCPeerConnection({ iceServers });
      peer = next;
      next.ontrack = (event) => {
        if (!element || peer !== next) return;
        element.srcObject = event.streams[0] ?? new MediaStream([event.track]);
        void element.play().catch(() => undefined);
      };
      next.onconnectionstatechange = () => {
        if (cancelled || peer !== next) return;
        if (next.connectionState === "connected") {
          live = true;
          setPhase("live");
        } else if (next.connectionState === "failed") {
          fallBack();
        } else if (next.connectionState === "disconnected") {
          window.setTimeout(() => {
            if (peer === next && next.connectionState === "disconnected") fallBack();
          }, 5_000);
        }
      };
      await next.setRemoteDescription({ type: "offer", sdp: offer });
      await next.setLocalDescription(await next.createAnswer());
      const sdp = await gathered(next);
      if (cancelled || !id || peer !== next) return;
      const sent = await liveCall({ action: "answer", id, sdp });
      if (!sent.ok) fallBack();
    }

    async function poll(iceServers: RTCIceServer[]) {
      if (cancelled || !id) return;
      const result = await liveCall<{ ended?: boolean; offer?: string | null; hidden?: boolean; frame?: string | null }>({ action: "view", id, ...(relay ? { relay: true } : {}) });
      if (cancelled) return;
      if (result.data?.ended) return end("The Windows screen is no longer available.");
      if (result.status === 403) return end("Live view is only available to admins.");
      misses = result.ok ? 0 : misses + 1;
      if (misses >= 8) return end("The connection was lost. Try reconnecting.");
      if (result.ok && result.data) {
        const data = result.data;
        setHidden(Boolean(data.hidden));
        if (relay) {
          if (data.frame || data.hidden) {
            live = true;
            setPhase("live");
            if (data.frame) setFrameImage(`data:image/jpeg;base64,${data.frame}`);
          }
        } else if (data.offer && !peer) {
          void answer(data.offer, iceServers).catch(fallBack);
        }
      }
      if (!live) {
        const waited = Date.now() - started;
        if (!relay && waited > 15_000) fallBack();
        else if (relay && waited > 45_000) return end("The Windows screen did not respond. Make sure GG Work Monitor is running.");
      }
      if (!cancelled) timer = window.setTimeout(() => void poll(iceServers), relay ? 1_000 : live ? 5_000 : 1_000);
    }

    window.addEventListener("pagehide", close);
    void (async () => {
      setPhase("connecting");
      setMessage(null);
      setFrameImage(null);
      await starting.get(userId);
      if (cancelled) return;
      const request = liveCall<{ id: string; relay?: boolean; iceServers: RTCIceServer[] }>({ action: "watch", userId });
      starting.set(userId, request);
      const result = await request;
      if (starting.get(userId) === request) starting.delete(userId);
      if (!result.ok || !result.data?.id) return end(result.data?.error ?? "Live view could not be started.");
      if (cancelled) return void liveCall({ action: "stop", id: result.data.id });
      id = result.data.id;
      relay = result.data.relay !== false;
      started = Date.now();
      await poll(result.data.iceServers ?? []);
    })();

    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [session, userId]);

  const running = session > 0 && phase !== "ended";
  const connecting = running && phase !== "live";
  const showing = phase === "live" && running;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          {compact ? "Live screen" : `${name}'s screen`}
          {showing ? <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white"><span className="size-1.5 animate-pulse rounded-full bg-white" /> LIVE</span> : null}
        </h3>
        <div className="flex gap-2">
          {showing ? (
            <button type="button" aria-label="Full screen" title="Full screen" onClick={() => void frame.current?.requestFullscreen?.().catch(() => undefined)} className="inline-flex size-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-primary)]"><Maximize2 className="size-4" /></button>
          ) : null}
          {running ? (
            <button type="button" onClick={() => { setPaused(true); setSession(0); setPhase("idle"); setHidden(false); setFrameImage(null); setMessage(null); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)]"><Square className="size-3.5" /> Stop</button>
          ) : (
            <button type="button" disabled={!available} onClick={() => { setPaused(false); setPhase("idle"); setSession((value) => value + 1); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white disabled:bg-slate-400 disabled:opacity-60"><Radio className="size-3.5" /> {phase === "ended" ? "Reconnect" : "Watch live"}</button>
          )}
        </div>
      </div>
      <div ref={frame} className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-slate-950">
        <video ref={video} muted playsInline autoPlay aria-label={`Live screen of ${name}`} className={`h-full w-full object-contain ${showing && !hidden && !frameImage ? "" : "invisible"}`} />
        {showing && !hidden && frameImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={frameImage} alt={`Live screen of ${name}`} className="absolute inset-0 h-full w-full object-contain" />
        ) : null}
        {showing && hidden ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-slate-300"><EyeOff className="size-7" /> Hidden while {name} is on a private portal page.</div>
        ) : null}
        {connecting ? (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-slate-300"><Loader2 className="size-6 animate-spin" /> Connecting to {name}&apos;s screen…</div>
        ) : null}
        {!running ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-sm text-slate-200">
            {lastShot ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/monitoring/screenshot?id=${lastShot}`} alt="" className="absolute inset-0 h-full w-full object-contain opacity-40" />
            ) : <MonitorOff className="size-8 text-slate-400" />}
            <p role="status" className="relative mx-4 max-w-md rounded-lg bg-slate-950/80 px-3 py-2">
              {!available && reason ? reason : message ?? "Ready to watch this Windows screen live."}
              {lastShot && lastShotTime ? <span className="block text-xs text-slate-400">Last saved screenshot at {lastShotTime}</span> : null}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Card control that opens a live preview in place. */
export function CardLivePreview({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 self-start text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-300">
        <Radio className="size-3" /> Preview live here
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <LiveScreen userId={userId} name={name} available reason={null} lastShot={null} lastShotTime={null} compact />
      <button type="button" onClick={() => setOpen(false)} className="text-[11px] font-semibold text-[var(--text-secondary)] hover:underline">Close preview</button>
    </div>
  );
}
