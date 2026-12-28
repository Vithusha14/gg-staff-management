"use client";

import { createClient } from "@/lib/supabase/client";

export const RECORDING_BUCKET = "gg-connect-recordings";
const SEGMENT_MS = 30_000;

const FORMATS = [
  { recorder: "audio/webm;codecs=opus", mime: "audio/webm", ext: "webm" },
  { recorder: "audio/webm", mime: "audio/webm", ext: "webm" },
  { recorder: "audio/ogg;codecs=opus", mime: "audio/ogg", ext: "ogg" },
  { recorder: "audio/mp4", mime: "audio/mp4", ext: "m4a" },
];

let uploads: Promise<void> = Promise.resolve();
const active = new Set<CallRecorder>();

/** Finishes any running recording. Uploads continue in the background. */
export async function flushCallRecordings() {
  await Promise.all([...active].map((recorder) => recorder.stop()));
}

export function recordingsUploaded() {
  return uploads;
}

type SpeakerMark = { at: number; speaker: string };

export class CallRecorder {
  private context: AudioContext;
  private mix: MediaStreamAudioDestinationNode;
  private sources = new Map<string, MediaStreamAudioSourceNode>();
  private meters = new Map<string, { speaker: string; analyser: AnalyserNode; samples: Float32Array<ArrayBuffer> }>();
  private meterTimer: number | null = null;
  private marks: SpeakerMark[] = [];
  private began = 0;
  private format: (typeof FORMATS)[number];
  private recorder: MediaRecorder | null = null;
  private timer: number | null = null;
  private stopped = false;
  private finishing: Promise<void> = Promise.resolve();

  static supported() {
    return typeof MediaRecorder !== "undefined" && typeof AudioContext !== "undefined"
      && FORMATS.some((format) => MediaRecorder.isTypeSupported(format.recorder));
  }

  constructor(private callId: string, private userId: string, private onError: (message: string) => void) {
    this.format = FORMATS.find((format) => MediaRecorder.isTypeSupported(format.recorder))!;
    this.context = new AudioContext();
    this.mix = this.context.createMediaStreamDestination();
    void this.context.resume().catch(() => undefined);
    active.add(this);
    this.startSegment();
    this.timer = window.setInterval(() => this.rotate(), SEGMENT_MS);
    this.meterTimer = window.setInterval(() => this.sample(), 250);
  }

  addTrack(track: MediaStreamTrack, speaker?: string) {
    if (this.stopped || track.kind !== "audio" || this.sources.has(track.id)) return;
    const source = this.context.createMediaStreamSource(new MediaStream([track]));
    source.connect(this.mix);
    this.sources.set(track.id, source);
    if (!speaker) return;
    const analyser = this.context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    this.meters.set(track.id, { speaker, analyser, samples: new Float32Array(analyser.fftSize) });
  }

  /** Notes who is speaking so the transcript can name each line. */
  private sample() {
    let loudest: string | null = null;
    let peak = 0.012;
    for (const meter of this.meters.values()) {
      meter.analyser.getFloatTimeDomainData(meter.samples);
      let sum = 0;
      for (const value of meter.samples) sum += value * value;
      const level = Math.sqrt(sum / meter.samples.length);
      if (level > peak) {
        peak = level;
        loudest = meter.speaker;
      }
    }
    if (loudest && this.marks.length < 200) this.marks.push({ at: Date.now() - this.began, speaker: loudest });
  }

  resume() {
    if (!this.stopped && this.context.state === "suspended") void this.context.resume().catch(() => undefined);
  }

  private startSegment() {
    const recorder = new MediaRecorder(this.mix.stream, { mimeType: this.format.recorder, audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    const began = Date.now();
    const marks: SpeakerMark[] = [];
    this.began = began;
    this.marks = marks;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    this.finishing = new Promise((resolve) => {
      recorder.onstop = () => {
        const length = Date.now() - began;
        if (chunks.length > 0 && length > 500) this.upload(new Blob(chunks, { type: this.format.mime }), began, length, marks);
        resolve();
      };
    });
    recorder.start();
    this.recorder = recorder;
  }

  private rotate() {
    if (this.stopped) return;
    const previous = this.recorder;
    this.startSegment();
    if (previous && previous.state !== "inactive") previous.stop();
  }

  private upload(blob: Blob, began: number, length: number, marks: SpeakerMark[]) {
    const { mime, ext } = this.format;
    const path = `${this.callId}/${this.userId}/${began}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    uploads = uploads.then(async () => {
      const supabase = createClient();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const stored = await supabase.storage.from(RECORDING_BUCKET).upload(path, blob, { contentType: mime, upsert: false });
        if (stored.error && !/exists|duplicate/i.test(stored.error.message)) {
          if (attempt === 2) this.onError("Part of the call recording could not be saved.");
          await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
          continue;
        }
        const { data: recording, error } = await supabase.rpc("chat_add_call_recording", {
          target: this.callId,
          path,
          mime,
          began: new Date(began).toISOString(),
          length_ms: length,
        });
        if (error) this.onError("Part of the call recording could not be saved.");
        else if (recording && marks.length) await supabase.rpc("chat_set_recording_speakers", { recording, timeline: marks });
        if (this.stopped) window.dispatchEvent(new Event("gg-call-records-changed"));
        return;
      }
    }).catch(() => this.onError("Part of the call recording could not be saved."));
  }

  async stop() {
    if (this.stopped) return this.finishing;
    this.stopped = true;
    active.delete(this);
    if (this.timer !== null) window.clearInterval(this.timer);
    if (this.meterTimer !== null) window.clearInterval(this.meterTimer);
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    await this.finishing;
    this.sources.forEach((source) => source.disconnect());
    this.sources.clear();
    void this.context.close().catch(() => undefined);
  }
}
