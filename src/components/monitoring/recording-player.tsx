"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";

type VideoInfo = {
  ready?: boolean;
  pending?: number;
  frameCount?: number;
  startedAt?: string | null;
  endedAt?: string | null;
  updatedAt?: string | null;
  setup?: boolean;
  error?: string;
};

function clock(value: string) {
  return new Date(value).toLocaleTimeString("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

async function loadVideoInfo(userId: string, day: string) {
  const response = await fetch(`/api/monitoring/video?userId=${userId}&day=${day}&info=1`, { cache: "no-store" });
  const data = (await response.json().catch(() => null)) as VideoInfo | null;
  if (!response.ok || !data) throw new Error(data?.error ?? "Screen video could not be loaded.");
  return data;
}

export async function downloadDayVideo(userId: string, day: string, name: string) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const info = await loadVideoInfo(userId, day);
    if (info.setup) throw new Error(info.error ?? "Run the monitoring video SQL, then refresh.");
    if (info.error) throw new Error(info.error);
    if (info.ready) break;
    if (!info.pending && !info.frameCount) throw new Error("No live screen video saved for this day.");
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    if (attempt === 79) throw new Error("The screen video is still being prepared. Try again.");
  }
  const response = await fetch(`/api/monitoring/video?userId=${userId}&day=${day}&download=1`, { cache: "no-store" });
  if (!response.ok) throw new Error("The video could not be downloaded. Try again.");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name.replace(/[^\w .-]+/g, "").trim() || "staff"}-${day}-screen.mp4`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function RecordingPlayer({ userId, day, name }: { userId: string; day: string; name: string }) {
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const tick = async () => {
      try {
        const next = await loadVideoInfo(userId, day);
        if (!alive) return;
        setInfo(next);
        setMessage(next.error ?? null);
        if (!next.ready && !next.setup && !next.error && (next.pending || next.frameCount)) {
          timer = window.setTimeout(() => void tick(), 800);
        }
      } catch (error: unknown) {
        if (alive) setMessage(error instanceof Error ? error.message : "Screen video could not be loaded.");
      }
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [userId, day]);

  async function download() {
    setBusy(true);
    setMessage(null);
    try {
      await downloadDayVideo(userId, day, name);
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : "The video could not be downloaded. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (message && !info?.ready) return <p className="text-xs text-slate-500 dark:text-slate-400">{message}</p>;
  if (!info) return <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"><Loader2 className="size-3.5 animate-spin" /> Preparing the saved screen video…</p>;
  if (!info.ready && (info.pending || info.frameCount)) {
    return <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"><Loader2 className="size-3.5 animate-spin" /> Saving this day as one video…</p>;
  }
  if (!info.ready) return <p className="text-xs text-slate-500 dark:text-slate-400">No live screen video saved for this day.</p>;

  const src = `/api/monitoring/video?userId=${userId}&day=${day}&v=${encodeURIComponent(info.updatedAt ?? "")}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          One saved video{info.startedAt && info.endedAt ? ` · ${clock(info.startedAt)}–${clock(info.endedAt)}` : ""} · kept until an admin deletes it
        </p>
        <button type="button" disabled={busy} onClick={() => void download()} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white disabled:opacity-60">
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />} Download video
        </button>
      </div>
      <video key={src} controls playsInline preload="metadata" aria-label={`Screen recording of ${name}`} className="aspect-video w-full rounded-xl bg-slate-950" src={src} />
      {message ? <p role="status" className="text-xs text-slate-500 dark:text-slate-400">{message}</p> : null}
    </div>
  );
}
