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

type Source = { source: MediaStreamAudioSourceNode; level: DynamicsCompressorNode };

export class CallRecorder {
  private context: AudioContext;
  private mix: MediaStreamAudioDestinationNode;
  private bus: DynamicsCompressorNode;
  private sources = new Map<string, Source>();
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
    this.context = new AudioContext({ latencyHint: "playback" });
    this.mix = this.context.createMediaStreamDestination();
    this.bus = this.compressor(-12, 6);
    this.bus.connect(this.mix);
    void this.context.resume().catch(() => undefined);
    active.add(this);
    this.startSegment();
    this.timer = window.setInterval(() => this.rotate(), SEGMENT_MS);
  }

  private compressor(threshold: number, ratio: number) {
    const node = this.context.createDynamicsCompressor();
    node.threshold.value = threshold;
    node.knee.value = 12;
    node.ratio.value = ratio;
    node.attack.value = 0.005;
    node.release.value = 0.25;
    return node;
  }

  addTrack(track: MediaStreamTrack) {
    if (this.stopped || track.kind !== "audio" || track.readyState !== "live" || this.sources.has(track.id)) return;
    const source = this.context.createMediaStreamSource(new MediaStream([track]));
    // Evens out loud and quiet speakers in the saved recording.
    const level = this.compressor(-28, 4);
    source.connect(level);
    level.connect(this.bus);
    this.sources.set(track.id, { source, level });
    track.addEventListener("ended", () => this.removeTrack(track.id), { once: true });
  }

  private removeTrack(id: string) {
    const entry = this.sources.get(id);
    if (!entry) return;
    entry.source.disconnect();
    entry.level.disconnect();
    this.sources.delete(id);
  }

  resume() {
    if (!this.stopped && this.context.state === "suspended") void this.context.resume().catch(() => undefined);
  }

  private startSegment() {
    const recorder = new MediaRecorder(this.mix.stream, { mimeType: this.format.recorder, audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    const began = Date.now();
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    this.finishing = new Promise((resolve) => {
      recorder.onstop = () => {
        const length = Date.now() - began;
        if (chunks.length > 0 && length > 500) this.upload(new Blob(chunks, { type: this.format.mime }), began, length);
        resolve();
      };
      recorder.onerror = () => resolve();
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

  private upload(blob: Blob, began: number, length: number) {
    const { mime, ext } = this.format;
    const path = `${this.callId}/${this.userId}/${began}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    uploads = uploads.then(async () => {
      const supabase = createClient();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const stored = await supabase.storage.from(RECORDING_BUCKET).upload(path, blob, { contentType: mime, upsert: false });
        if (stored.error && !/exists|duplicate/i.test(stored.error.message)) {
          if (attempt === 2) this.onError("Part of the call recording could not be saved.");
          else await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
          continue;
        }
        const { error } = await supabase.rpc("chat_add_call_recording", {
          target: this.callId,
          path,
          mime,
          began: new Date(began).toISOString(),
          length_ms: length,
        });
        if (error) this.onError("Part of the call recording could not be saved.");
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
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    await Promise.race([this.finishing, new Promise((resolve) => window.setTimeout(resolve, 2000))]);
    [...this.sources.keys()].forEach((id) => this.removeTrack(id));
    void this.context.close().catch(() => undefined);
  }
}
