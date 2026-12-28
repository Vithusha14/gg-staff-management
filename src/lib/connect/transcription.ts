"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { RECORDING_BUCKET, recordingsUploaded } from "@/lib/connect/call-recorder";

type Mark = { at: number; speaker: string };
type Job = { id: string; callId: string; path: string; mime: string; durationMs: number; speakers: Mark[] };
type Line = { at: number; body: string; speaker: string | null };
type Status = { callId: string | null; error: string | null };

const RATE = 16000;
let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { resolve: (text: string) => void; reject: (error: Error) => void }>();
let cloud: Promise<boolean> | null = null;
let running = false;
let paused = false;
const queue: (string | null)[] = [];
const failed = new Set<string>();
let status: Status = { callId: null, error: null };
const listeners = new Set<() => void>();
const idle: Status = { callId: null, error: null };

function setStatus(next: Status) {
  status = next;
  listeners.forEach((listener) => listener());
}

export function useTranscriptionStatus() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
    () => idle,
  );
}

function hasCloud() {
  cloud ??= fetch("/api/connect/transcribe")
    .then((response) => (response.ok ? response.json() : { cloud: false }))
    .then((body: { cloud?: boolean }) => Boolean(body.cloud))
    .catch(() => false);
  return cloud;
}

function recognise(audio: Float32Array) {
  if (!worker) {
    worker = new Worker(new URL("./transcribe.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ id: number; text?: string; error?: string }>) => {
      const entry = waiting.get(event.data.id);
      waiting.delete(event.data.id);
      if (event.data.error) entry?.reject(new Error(event.data.error));
      else entry?.resolve(event.data.text ?? "");
    };
    worker.onerror = () => {
      waiting.forEach((entry) => entry.reject(new Error("The speech model could not start.")));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++nextId;
  return new Promise<string>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, audio }, [audio.buffer]);
  });
}

function speakerBetween(marks: Mark[], start: number, end: number) {
  const counts = new Map<string, number>();
  for (const mark of marks) {
    if (mark.at >= start - 250 && mark.at <= end) counts.set(mark.speaker, (counts.get(mark.speaker) ?? 0) + 1);
  }
  let best: string | null = null;
  let top = 0;
  for (const [speaker, count] of counts) {
    if (count > top) {
      best = speaker;
      top = count;
    }
  }
  return best;
}

/** Splits a segment into turns by speaker and pauses. */
export function speakerTurns(marks: Mark[], durationMs: number) {
  const turns: { start: number; end: number; speaker: string }[] = [];
  for (const mark of [...marks].sort((a, b) => a.at - b.at)) {
    const last = turns[turns.length - 1];
    if (last && last.speaker === mark.speaker && mark.at - last.end < 1200) last.end = mark.at + 250;
    else turns.push({ start: mark.at, end: mark.at + 250, speaker: mark.speaker });
  }
  const merged: typeof turns = [];
  for (const turn of turns) {
    const last = merged[merged.length - 1];
    if (last && (turn.end - turn.start < 750 || last.end - last.start < 750 || (last.speaker === turn.speaker && turn.start - last.end < 1500))) {
      if (turn.end - turn.start > last.end - last.start) last.speaker = turn.speaker;
      last.end = turn.end;
    } else merged.push({ ...turn });
  }
  return merged.map((turn, index) => ({
    speaker: turn.speaker,
    start: Math.max(0, index === 0 ? turn.start - 400 : Math.max(merged[index - 1].end, turn.start - 300)),
    end: Math.min(durationMs, index === merged.length - 1 ? turn.end + 500 : Math.min(merged[index + 1].start, turn.end + 400)),
  })).filter((turn) => turn.end - turn.start >= 500);
}

function hasSpeech(audio: Float32Array) {
  let loud = 0;
  const frame = 1600;
  for (let i = 0; i + frame <= audio.length; i += frame) {
    let sum = 0;
    for (let j = i; j < i + frame; j += 1) sum += audio[j] * audio[j];
    if (Math.sqrt(sum / frame) > 0.01) loud += 1;
  }
  return loud >= 3;
}

function cleanText(text: string) {
  const value = text.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  if (!/[\p{L}\p{N}]/u.test(value)) return "";
  if (/^(thank you\.?|thanks for watching!?|you\.?|bye\.?)$/i.test(value)) return "";
  return value;
}

async function decode(blob: Blob) {
  const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const bytes = await blob.arrayBuffer();
  let buffer: AudioBuffer;
  try {
    buffer = await new Offline(1, 1, RATE).decodeAudioData(bytes.slice(0));
  } catch {
    buffer = await new Offline(1, 1, 44100).decodeAudioData(bytes);
  }
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  const mono = channels.length === 1 ? channels[0] : channels[0].map((_, i) => channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length);
  if (buffer.sampleRate === RATE) return mono;
  const ratio = buffer.sampleRate / RATE;
  const out = new Float32Array(Math.floor(mono.length / ratio));
  for (let i = 0; i < out.length; i += 1) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.min(mono.length, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = from; j < to; j += 1) sum += mono[j];
    out[i] = sum / (to - from);
  }
  return out;
}

async function transcribeJob(job: Job): Promise<Line[]> {
  const marks = Array.isArray(job.speakers) ? job.speakers : [];
  if (await hasCloud()) {
    const response = await fetch("/api/connect/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recording: job.id }),
    });
    if (response.ok) {
      const body = (await response.json()) as { segments: { start: number; end: number; text: string }[] };
      return body.segments
        .map((item) => ({ at: Math.round(item.start), body: cleanText(item.text), speaker: speakerBetween(marks, item.start, item.end || job.durationMs) }))
        .filter((line) => line.body);
    }
  }
  const supabase = createClient();
  const { data, error } = await supabase.storage.from(RECORDING_BUCKET).download(job.path);
  if (error || !data) throw new Error("The recording could not be loaded.");
  const audio = await decode(data);
  const duration = (audio.length / RATE) * 1000;
  const found: { start: number; end: number; speaker: string | null }[] = speakerTurns(marks, duration);
  const sliceOf = (start: number, end: number) => audio.subarray(Math.floor((start / 1000) * RATE), Math.floor((end / 1000) * RATE));
  // Keep quiet speech the speaker meter missed by giving each gap to a neighbouring turn.
  found.forEach((turn, index) => {
    const next = found[index + 1];
    if (index === 0 && turn.start > 0 && hasSpeech(sliceOf(0, turn.start))) turn.start = 0;
    const limit = next ? next.start : duration;
    if (limit - turn.end > 300 && hasSpeech(sliceOf(turn.end, limit))) {
      if (next) {
        const middle = (turn.end + limit) / 2;
        turn.end = middle;
        next.start = middle;
      } else turn.end = duration;
    }
  });
  const turns = found.length ? found : [{ start: 0, end: duration, speaker: speakerBetween(marks, 0, duration) }];
  const lines: Line[] = [];
  for (const turn of turns.slice(0, 60)) {
    const slice = audio.slice(Math.floor((turn.start / 1000) * RATE), Math.floor((turn.end / 1000) * RATE));
    if (!hasSpeech(slice)) continue;
    const body = cleanText(await recognise(slice));
    if (body) lines.push({ at: Math.round(turn.start), body, speaker: turn.speaker });
  }
  return lines;
}

async function drain() {
  if (running) return;
  running = true;
  const supabase = createClient();
  try {
    await recordingsUploaded();
    while (queue.length && !paused) {
      const target = queue.shift() ?? null;
      let changed = false;
      const skipped: string[] = [];
      for (let count = 0; count < 400 && !paused; count += 1) {
        const { data, error } = await supabase.rpc("chat_claim_transcription", { target });
        if (error || !data) break;
        const job = data as Job;
        if (failed.has(job.id)) {
          // Hold a failed segment so the next claim moves on to another one.
          skipped.push(job.id);
          if (skipped.length > 20) break;
          continue;
        }
        setStatus({ callId: job.callId, error: null });
        try {
          const lines = await transcribeJob(job);
          const saved = await supabase.rpc("chat_save_transcription", { recording: job.id, lines: lines.slice(0, 100) });
          if (saved.error) throw new Error(saved.error.message);
          changed = true;
          window.dispatchEvent(new CustomEvent("gg-transcript-updated", { detail: job.callId }));
        } catch (cause) {
          failed.add(job.id);
          await supabase.rpc("chat_release_transcription", { recording: job.id });
          setStatus({ callId: null, error: cause instanceof Error ? cause.message : "Transcription failed." });
          queue.length = 0;
          break;
        }
      }
      for (const recording of skipped) await supabase.rpc("chat_release_transcription", { recording });
      if (changed) window.dispatchEvent(new Event("gg-call-records-changed"));
    }
  } finally {
    running = false;
    if (status.callId) setStatus({ callId: null, error: status.error });
  }
}

/** Generates transcripts from saved recordings, for one call or every pending call. */
export function transcribeCalls(callId: string | null = null, retry = false) {
  if (retry) {
    failed.clear();
    setStatus({ callId: status.callId, error: null });
  }
  if (!queue.includes(callId)) queue.push(callId);
  void drain();
}

/** Keeps the computer free while a call is live. */
export function pauseTranscription(value: boolean) {
  paused = value;
  if (!value && queue.length) void drain();
}

/** Background transcription runs on computers so phones keep their battery and data. */
export function canTranscribeInBackground() {
  return typeof Worker !== "undefined" && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}
