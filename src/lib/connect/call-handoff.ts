import type { ConnectCall } from "@/lib/connect/types";

type HandoffCall = Pick<ConnectCall, "id" | "channelId" | "startedBy" | "kind" | "createdAt">;
type Handoff = { userId: string; call: HandoffCall; media: Promise<MediaStream>; timer: ReturnType<typeof setTimeout> };

const store = globalThis as typeof globalThis & { __ggHandoff?: Handoff | null };

export function callMedia(video: boolean): MediaStreamConstraints {
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: { ideal: 1 },
      sampleRate: { ideal: 48000 },
      voiceIsolation: true,
    } as MediaTrackConstraints,
    video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } } : false,
  };
}

function release(handoff: Handoff) {
  clearTimeout(handoff.timer);
  void handoff.media.then((media) => media.getTracks().forEach((track) => track.stop())).catch(() => undefined);
}

/** Starts the microphone during the Accept click and holds it until GG Connect opens. */
export function handOffCall(userId: string, call: HandoffCall) {
  if (store.__ggHandoff) release(store.__ggHandoff);
  const media = navigator.mediaDevices?.getUserMedia
    ? navigator.mediaDevices.getUserMedia(callMedia(call.kind === "video"))
    : Promise.reject(new Error("This browser does not support calls."));
  media.catch(() => undefined);
  const handoff: Handoff = {
    userId,
    call,
    media,
    timer: setTimeout(() => {
      if (store.__ggHandoff !== handoff) return;
      store.__ggHandoff = null;
      release(handoff);
    }, 45_000),
  };
  store.__ggHandoff = handoff;
}

export function pendingHandoff(userId: string) {
  return store.__ggHandoff?.userId === userId ? store.__ggHandoff.call : null;
}

export function takeHandoff(userId: string) {
  const handoff = store.__ggHandoff;
  if (!handoff || handoff.userId !== userId) return null;
  store.__ggHandoff = null;
  clearTimeout(handoff.timer);
  return handoff;
}

export function dropHandoff(handoff: Handoff) {
  release(handoff);
}
