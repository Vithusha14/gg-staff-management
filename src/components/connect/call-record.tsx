"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Headphones, Loader2, Lock, Pause, Pencil, Play, RefreshCw, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { RECORDING_BUCKET } from "@/lib/connect/call-recorder";
import { canTranscribeInBackground, transcribeCalls, useTranscriptionStatus } from "@/lib/connect/transcription";

type Segment = { id: string; path: string; mime: string; startedAt: string; durationMs: number };
type Line = { id: string; speakerId: string | null; body: string; spokenAt: string; editedAt: string | null };
type RecordData = { title: string | null; notes: string | null; updatedAt: string | null; pendingTranscripts?: number; recordings: Segment[]; transcript: Line[] };

export function CallRecord({
  callId,
  names,
  isAdmin,
  finished,
  onChanged,
}: {
  callId: string;
  names: Record<string, string>;
  isAdmin: boolean;
  finished: boolean;
  onChanged: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [data, setData] = useState<RecordData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [lineEdit, setLineEdit] = useState<{ id: string; body: string } | null>(null);
  const [confirm, setConfirm] = useState<"recording" | "call" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void supabase.rpc("chat_call_record", { target: callId }).then(({ data: result, error: rpcError }) => {
      if (cancelled) return;
      if (rpcError || !result) setError(rpcError?.message ?? "This call record could not be loaded.");
      else setData(result as RecordData);
    });
    return () => {
      cancelled = true;
    };
  }, [callId, supabase, version]);

  const transcription = useTranscriptionStatus();
  const pending = data?.pendingTranscripts ?? 0;
  const transcribing = transcription.callId === callId;
  const requested = useRef(false);

  useEffect(() => {
    const updated = (event: Event) => {
      if ((event as CustomEvent<string>).detail === callId) setVersion((value) => value + 1);
    };
    window.addEventListener("gg-transcript-updated", updated);
    return () => window.removeEventListener("gg-transcript-updated", updated);
  }, [callId]);

  useEffect(() => {
    if (!finished || !pending || requested.current || !canTranscribeInBackground()) return;
    requested.current = true;
    transcribeCalls(callId);
  }, [finished, pending, callId]);

  useEffect(() => {
    if (!finished || !pending || transcribing) return;
    const timer = window.setInterval(() => setVersion((value) => value + 1), 8000);
    return () => window.clearInterval(timer);
  }, [finished, pending, transcribing]);

  async function run(action: () => PromiseLike<{ error: { message: string } | null; data?: unknown }>, reload = true) {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (result.error) {
      setError(result.error.message);
      return false;
    }
    onChanged();
    if (reload) setVersion((value) => value + 1);
    return true;
  }

  async function removeFiles(paths: unknown) {
    const list = Array.isArray(paths) ? (paths as string[]) : [];
    if (list.length) await supabase.storage.from(RECORDING_BUCKET).remove(list);
  }

  async function destroy(what: "recording" | "call") {
    setConfirm(null);
    await run(async () => {
      const result = await supabase.rpc(what === "call" ? "chat_admin_delete_call" : "chat_admin_delete_recording", { target: callId });
      if (!result.error) await removeFiles(result.data);
      return result;
    }, what !== "call");
  }

  if (!data) {
    return <p className="mt-3 text-xs text-[var(--text-muted)]">{error ?? "Loading call record…"}</p>;
  }

  return (
    <div className="mt-3 space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
          <Headphones className="size-3.5" /> Call record
        </p>
        {isAdmin ? (
          editing ? null : (
            <button type="button" onClick={() => { setTitle(data.title ?? ""); setNotes(data.notes ?? ""); setEditing(true); }} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1 text-xs font-semibold">
              <Pencil className="size-3" /> Edit record
            </button>
          )
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"><Lock className="size-3" /> View only</span>
        )}
      </div>

      {error ? <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p> : null}

      {isAdmin && editing ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => supabase.rpc("chat_admin_update_call", { target: callId, title, notes })).then((ok) => { if (ok) setEditing(false); });
          }}
        >
          <label className="block text-xs font-semibold">
            Title
            <input value={title} maxLength={140} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Visa follow-up" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm font-normal" />
          </label>
          <label className="block text-xs font-semibold">
            Notes
            <textarea value={notes} maxLength={4000} rows={3} onChange={(event) => setNotes(event.target.value)} placeholder="Summary or follow-up actions" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm font-normal" />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Save</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold">Cancel</button>
          </div>
        </form>
      ) : data.notes ? (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Notes</p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{data.notes}</p>
        </div>
      ) : null}

      {data.recordings.length ? (
        <RecordingPlayer key={data.recordings.map((segment) => segment.id).join(",")} segments={data.recordings} callId={callId} />
      ) : (
        <p className="text-xs text-[var(--text-muted)]">No recording is available for this call.</p>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Transcript</p>
          {finished && pending > 0 && !transcribing ? (
            <button type="button" onClick={() => transcribeCalls(callId, true)} className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
              <RefreshCw className="size-3" /> {transcription.error ? "Retry transcript" : "Create transcript"}
            </button>
          ) : null}
          {isAdmin && finished && data.recordings.length > 0 && pending === 0 && data.pendingTranscripts !== undefined ? (
            <button type="button" disabled={busy} onClick={() => {
              if (!window.confirm("Replace this transcript with a new one from the recording?")) return;
              void run(() => supabase.rpc("chat_admin_reset_transcript", { target: callId })).then((ok) => { if (ok) transcribeCalls(callId, true); });
            }} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]">
              <RefreshCw className="size-3" /> Regenerate
            </button>
          ) : null}
        </div>
        {transcribing ? (
          <p role="status" className="mt-2 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <Loader2 className="size-3.5 animate-spin" /> Creating transcript from the recording… {Math.max(0, data.recordings.length - pending)} of {data.recordings.length} done
          </p>
        ) : pending > 0 ? (
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {!finished ? "The transcript is created from the recording after the call ends." : transcription.error ? `The transcript could not be created: ${transcription.error}` : "The transcript for this recording is being prepared."}
          </p>
        ) : null}
        {data.transcript.length === 0 ? (
          pending > 0 ? null : (
            <p className="mt-1 text-xs text-[var(--text-muted)]">{data.recordings.length ? "No speech was found in this recording." : "No transcript is available for this call."}</p>
          )
        ) : (
          <ol className="mt-2 max-h-72 space-y-2 overflow-y-auto pr-1">
            {data.transcript.map((line) => (
              <li key={line.id} className="rounded-xl bg-[var(--bg-card)] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold">
                    {(line.speakerId && names[line.speakerId]) || "Participant"}
                    <span className="ml-2 font-normal text-[var(--text-muted)]">{new Date(line.spokenAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>
                    {line.editedAt ? <span className="ml-2 font-normal text-[var(--text-muted)]">edited</span> : null}
                  </p>
                  {isAdmin && lineEdit?.id !== line.id ? (
                    <span className="flex gap-1">
                      <button type="button" aria-label="Edit transcript line" onClick={() => setLineEdit({ id: line.id, body: line.body })} className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"><Pencil className="size-3" /></button>
                      <button type="button" aria-label="Delete transcript line" disabled={busy} onClick={() => void run(() => supabase.rpc("chat_admin_update_transcript", { line: line.id, content: "" }))} className="rounded p-1 text-[var(--text-muted)] hover:text-rose-600"><Trash2 className="size-3" /></button>
                    </span>
                  ) : null}
                </div>
                {isAdmin && lineEdit?.id === line.id ? (
                  <form className="mt-1 flex gap-2" onSubmit={(event) => {
                    event.preventDefault();
                    void run(() => supabase.rpc("chat_admin_update_transcript", { line: line.id, content: lineEdit.body })).then((ok) => { if (ok) setLineEdit(null); });
                  }}>
                    <input autoFocus value={lineEdit.body} maxLength={2000} onChange={(event) => setLineEdit({ id: line.id, body: event.target.value })} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-sm" />
                    <button type="submit" disabled={busy} className="text-xs font-semibold text-[var(--accent)]">Save</button>
                    <button type="button" onClick={() => setLineEdit(null)} className="text-xs font-semibold">Cancel</button>
                  </form>
                ) : (
                  <p className="mt-0.5 text-sm leading-6">{line.body}</p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {data.updatedAt ? <p className="text-[11px] text-[var(--text-muted)]">Updated by admin {new Date(data.updatedAt).toLocaleString()}</p> : null}

      {isAdmin && finished ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
          {confirm ? (
            <>
              <span className="text-xs font-semibold">{confirm === "call" ? "Delete this call and its recording permanently?" : "Delete this recording permanently?"}</span>
              <button type="button" disabled={busy} onClick={() => void destroy(confirm)} className="rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white">Delete</button>
              <button type="button" onClick={() => setConfirm(null)} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold">Cancel</button>
            </>
          ) : (
            <>
              {data.recordings.length ? (
                <button type="button" onClick={() => setConfirm("recording")} className="inline-flex items-center gap-1 rounded-full border border-rose-300 px-3 py-1 text-xs font-semibold text-rose-600"><Trash2 className="size-3" /> Delete recording</button>
              ) : null}
              <button type="button" onClick={() => setConfirm("call")} className="inline-flex items-center gap-1 rounded-full border border-rose-300 px-3 py-1 text-xs font-semibold text-rose-600"><Trash2 className="size-3" /> Delete call</button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function RecordingPlayer({ segments, callId }: { segments: Segment[]; callId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const audioRef = useRef<HTMLAudioElement>(null);
  const urls = useRef(new Map<string, { url: string; at: number }>());
  const [index, setIndex] = useState(0);
  const [offset, setOffset] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const indexRef = useRef(0);
  const total = segments.reduce((sum, segment) => sum + segment.durationMs, 0);
  const before = segments.slice(0, index).reduce((sum, segment) => sum + segment.durationMs, 0);
  const position = Math.min(total, before + offset);

  async function urlFor(segment: Segment) {
    const cached = urls.current.get(segment.path);
    if (cached && Date.now() - cached.at < 40_000) return cached.url;
    const { data, error: signError } = await supabase.storage.from(RECORDING_BUCKET).createSignedUrl(segment.path, 600);
    if (signError || !data?.signedUrl) throw new Error("The recording could not be loaded.");
    urls.current.set(segment.path, { url: data.signedUrl, at: Date.now() });
    return data.signedUrl;
  }

  async function playFrom(next: number, startMs: number, autoplay = true) {
    const audio = audioRef.current;
    const segment = segments[next];
    if (!audio || !segment) return;
    indexRef.current = next;
    setIndex(next);
    setOffset(startMs);
    setLoading(true);
    setError(null);
    try {
      const url = await urlFor(segment);
      if (indexRef.current !== next) return;
      if (audio.src !== url) {
        audio.src = url;
        await new Promise<void>((resolve, reject) => {
          audio.onloadedmetadata = () => resolve();
          audio.onerror = () => reject(new Error("This recording could not be played."));
        });
      }
      audio.currentTime = startMs / 1000;
      if (autoplay) await audio.play();
      const following = segments[next + 1];
      if (following) void urlFor(following).catch(() => undefined);
    } catch (cause) {
      setPlaying(false);
      setError(cause instanceof Error ? cause.message : "This recording could not be played.");
    } finally {
      setLoading(false);
    }
  }

  function seek(ms: number) {
    let remaining = ms;
    for (let i = 0; i < segments.length; i += 1) {
      if (remaining < segments[i].durationMs || i === segments.length - 1) {
        void playFrom(i, Math.min(remaining, segments[i].durationMs), playing);
        return;
      }
      remaining -= segments[i].durationMs;
    }
  }

  async function download() {
    setLoading(true);
    setError(null);
    try {
      const blob = await joinSegments(segments, async (segment) => {
        const { data, error: downloadError } = await supabase.storage.from(RECORDING_BUCKET).download(segment.path);
        if (downloadError || !data) throw new Error("The recording could not be downloaded.");
        return data;
      });
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = `gg-connect-call-${callId.slice(0, 8)}.wav`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 5000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The recording could not be downloaded.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-xl bg-[var(--bg-card)] p-3">
      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={(event) => { if (!event.currentTarget.ended) setPlaying(false); }}
        onTimeUpdate={(event) => setOffset(event.currentTarget.currentTime * 1000)}
        onEnded={() => {
          const next = indexRef.current + 1;
          if (next < segments.length) void playFrom(next, 0);
          else {
            setPlaying(false);
            void playFrom(0, 0, false);
          }
        }}
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={playing ? "Pause recording" : "Play recording"}
          disabled={loading}
          onClick={() => {
            const audio = audioRef.current;
            if (playing) audio?.pause();
            else if (audio?.src) void audio.play().catch(() => void playFrom(indexRef.current, offset));
            else void playFrom(indexRef.current, offset);
          }}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white disabled:opacity-60"
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <div className="min-w-0 flex-1">
          <input type="range" aria-label="Recording position" min={0} max={Math.max(total, 1)} step={500} value={position} onChange={(event) => seek(Number(event.target.value))} className="w-full accent-[var(--accent)]" />
          <div className="flex justify-between text-[11px] tabular-nums text-[var(--text-muted)]">
            <span>{clock(position)}</span>
            <span>{clock(total)}</span>
          </div>
        </div>
        <button type="button" aria-label="Download recording" title="Download recording" disabled={loading} onClick={() => void download()} className="rounded-full border border-[var(--border)] p-2 disabled:opacity-60">
          <Download className="size-4" />
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-xs text-rose-600">{error}</p> : null}
    </div>
  );
}

async function joinSegments(segments: Segment[], fetchSegment: (segment: Segment) => Promise<Blob>) {
  const rate = 16000;
  const decoder = new OfflineAudioContext(1, 1, rate);
  const parts: Float32Array[] = [];
  for (const segment of segments) {
    const buffer = await decoder.decodeAudioData(await (await fetchSegment(segment)).arrayBuffer());
    parts.push(buffer.getChannelData(0));
  }
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const view = new DataView(new ArrayBuffer(44 + length * 2));
  const write = (at: number, text: string) => [...text].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, length * 2, true);
  let at = 44;
  for (const part of parts) {
    for (const sample of part) {
      view.setInt16(at, Math.max(-1, Math.min(1, sample)) * 32767, true);
      at += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

export function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
