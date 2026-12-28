import { useEffect, useSyncExternalStore } from "react";

const STORAGE_KEY = "gg-connect-call-sound";

type RingState = {
  context: AudioContext | null;
  timer: ReturnType<typeof setInterval> | null;
  nodes: OscillatorNode[];
  audio: HTMLAudioElement | null;
  active: boolean;
  notes: Map<string, Notification>;
};

// Kept on the global object so a reloaded module can still stop an earlier ring.
const store = globalThis as typeof globalThis & { __ggRing?: RingState };
const ring: RingState = (store.__ggRing ??= { context: null, timer: null, nodes: [], audio: null, active: false, notes: new Map() });
let armed = false;

function audioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  ring.context ??= new AudioCtor();
  return ring.context;
}

export function callSoundEnabled() {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

function subscribeCallSound(onChange: () => void) {
  window.addEventListener("gg-connect-call-sound", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("gg-connect-call-sound", onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useCallSound() {
  return useSyncExternalStore(subscribeCallSound, callSoundEnabled, () => true);
}

export function setCallSoundEnabled(enabled: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // The toggle still works for this page if storage is blocked.
  }
  window.dispatchEvent(new Event("gg-connect-call-sound"));
}

export function unlockCallSound() {
  const ctx = audioContext();
  if (ctx?.state === "suspended") void ctx.resume();
  if (ring.active && ring.audio?.paused) playRingAudio(ring.audio);
}

function playRingAudio(audio: HTMLAudioElement) {
  void audio.play().then(() => {
    if (!ring.active || ring.audio !== audio) audio.pause();
  }).catch(() => {
    // A later tap resumes the ring while the call is still waiting.
  });
}

/** Resume audio after the first click so a later ringtone is allowed to play. */
export function armCallSound() {
  if (armed || typeof window === "undefined") return;
  armed = true;
  const unlock = () => {
    if (callSoundEnabled()) unlockCallSound();
  };
  window.addEventListener("pointerdown", unlock);
}

function tone(ctx: AudioContext, frequency: number, start: number, duration: number, nodes: OscillatorNode[]) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  const at = ctx.currentTime + start;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(at);
  osc.stop(at + duration + 0.05);
  nodes.push(osc);
}

function ringWavUrl() {
  const sampleRate = 22050;
  const seconds = 2.2;
  const samples = Math.floor(sampleRate * seconds);
  const data = new Uint8Array(44 + samples * 2);
  const view = new DataView(data.buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) data[offset + i] = text.charCodeAt(i);
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i += 1) {
    const t = i / sampleRate;
    const burst = (t >= 0 && t < 0.35) || (t >= 0.5 && t < 0.85);
    const freq = t < 0.5 ? 440 : 480;
    const sample = burst ? Math.sin(2 * Math.PI * freq * t) * 0.45 : 0;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  return URL.createObjectURL(new Blob([data], { type: "audio/wav" }));
}

export function startRingtone() {
  if (ring.active) {
    unlockCallSound();
    return;
  }
  stopRingtone();
  ring.active = true;
  unlockCallSound();
  const ctx = audioContext();
  if (ctx) {
    const pulse = () => {
      if (!ring.active || ctx.state !== "running") return;
      ring.nodes = [];
      tone(ctx, 440, 0, 0.16, ring.nodes);
      tone(ctx, 480, 0.2, 0.16, ring.nodes);
      tone(ctx, 440, 0.46, 0.16, ring.nodes);
      tone(ctx, 480, 0.66, 0.16, ring.nodes);
    };
    void ctx.resume().then(pulse).catch(() => undefined);
    ring.timer = setInterval(pulse, 2200);
  }
  if (typeof Audio === "undefined") return;
  const audio = new Audio(ringWavUrl());
  audio.loop = true;
  audio.volume = 1;
  ring.audio = audio;
  playRingAudio(audio);
}

export function stopRingtone() {
  ring.active = false;
  if (ring.timer) clearInterval(ring.timer);
  ring.timer = null;
  for (const node of ring.nodes) {
    try {
      node.stop();
      node.disconnect();
    } catch {
      // The oscillator already finished.
    }
  }
  ring.nodes = [];
  const audio = ring.audio;
  ring.audio = null;
  if (audio) {
    audio.pause();
    audio.muted = true;
    const src = audio.src;
    audio.removeAttribute("src");
    audio.load();
    if (src.startsWith("blob:")) URL.revokeObjectURL(src);
  }
}

export function previewCallSound() {
  unlockCallSound();
  playMissedTone();
}

export function playMissedTone() {
  const ctx = audioContext();
  if (!ctx) return;
  void ctx.resume();
  const nodes: OscillatorNode[] = [];
  tone(ctx, 523, 0, 0.12, nodes);
  tone(ctx, 392, 0.16, 0.22, nodes);
}

export function incomingCallLabel(kind: "audio" | "video" | "meeting") {
  return kind === "video" ? "Incoming video call" : kind === "meeting" ? "Incoming meeting" : "Incoming audio call";
}

export function incomingCallTitle(kind: "audio" | "video" | "meeting", from: string) {
  return `${from} · ${incomingCallLabel(kind)}`;
}

type BrandedOptions = NotificationOptions & { image?: string; timestamp?: number };

/** Global Guidance branding shared by every browser notification. */
export function brandedNotification(): BrandedOptions {
  const asset = (path: string) => new URL(path, window.location.origin).href;
  return {
    icon: asset("/brand/gg-mark-dark.png"),
    badge: asset("/brand/gg-mark-dark.png"),
    image: asset("/brand/gg-call-notification.png"),
    timestamp: Date.now(),
    requireInteraction: true,
  };
}

let workerAlerts: Promise<ServiceWorkerRegistration | null> | null = null;
const workerNotes = new Map<string, string>();

export type OpenConnect = { channelId?: string | null; answer?: string | null };

function onWorkerMessage(event: MessageEvent<OpenConnect & { type?: string }>) {
  if (event.data?.type === "gg-connect-open") {
    window.dispatchEvent(new CustomEvent<OpenConnect>("gg-connect-open", { detail: { channelId: event.data.channelId, answer: event.data.answer } }));
  }
}

export function alertWorker() {
  if (!("serviceWorker" in navigator)) return Promise.resolve(null);
  workerAlerts ??= (async () => {
    navigator.serviceWorker.removeEventListener("message", onWorkerMessage);
    navigator.serviceWorker.addEventListener("message", onWorkerMessage);
    await navigator.serviceWorker.register("/gg-call-alerts.js", { updateViaCache: "none" });
    return navigator.serviceWorker.ready;
  })().catch(() => {
    workerAlerts = null;
    return null;
  });
  return workerAlerts;
}

const pushState = globalThis as typeof globalThis & { __ggPushActive?: boolean };

/** While push alerts are on, the service worker owns the browser notification. */
export function setPushActive(active: boolean) {
  pushState.__ggPushActive = active;
}

function showWorkerNotification(title: string, options: BrandedOptions, tag: string) {
  const key = `${title}\n${options.body}`;
  if (workerNotes.get(tag) === key) return;
  workerNotes.set(tag, key);
  void alertWorker().then(async (registration) => {
    if (!registration || workerNotes.get(tag) !== key) return;
    await registration.showNotification(title, options);
    if (!workerNotes.has(tag)) (await registration.getNotifications({ tag })).forEach((note) => note.close());
  }).catch(() => undefined);
}

export function showIncomingNotification(title: string, body: string, tag: string, fallback = false) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (pushState.__ggPushActive && !fallback) return;
  const existing = ring.notes.get(tag);
  if (existing?.title === title && existing.body === body) return;
  const options: BrandedOptions = { ...brandedNotification(), body, tag, silent: true };
  try {
    const note = new Notification(title, options);
    ring.notes.set(tag, note);
    note.onclose = () => {
      if (ring.notes.get(tag) === note) ring.notes.delete(tag);
    };
    note.onclick = () => {
      window.focus();
      window.dispatchEvent(new Event("gg-connect-open"));
      note.close();
    };
  } catch {
    showWorkerNotification(title, options, tag);
  }
}

export function closeIncomingNotification(tag: string) {
  const note = ring.notes.get(tag);
  ring.notes.delete(tag);
  note?.close();
  workerNotes.delete(tag);
  if (workerAlerts) {
    void workerAlerts.then(async (registration) => {
      (await registration?.getNotifications({ tag }))?.forEach((item) => {
        if ((item.data as { push?: string } | null)?.push !== "missed") item.close();
      });
    }).catch(() => undefined);
  }
}

export function requestCallAlerts() {
  unlockCallSound();
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    void Notification.requestPermission().then(() => window.dispatchEvent(new Event("gg-connect-alerts")));
  }
}

let askedAlerts = false;

export function askCallAlertsOnce() {
  if (askedAlerts) return;
  askedAlerts = true;
  try {
    if (window.sessionStorage.getItem("gg-connect-alerts-asked")) return;
    window.sessionStorage.setItem("gg-connect-alerts-asked", "1");
  } catch {
    // Ask for this page only.
  }
  requestCallAlerts();
}

/** Asks for notification permission on the first click anywhere in the portal. */
export function armCallAlerts() {
  if (typeof Notification === "undefined" || Notification.permission !== "default") return () => undefined;
  const ask = () => {
    window.removeEventListener("click", ask, true);
    askCallAlertsOnce();
  };
  window.addEventListener("click", ask, true);
  return () => window.removeEventListener("click", ask, true);
}

function subscribeAlerts(onChange: () => void) {
  window.addEventListener("gg-connect-alerts", onChange);
  window.addEventListener("focus", onChange);
  return () => {
    window.removeEventListener("gg-connect-alerts", onChange);
    window.removeEventListener("focus", onChange);
  };
}

export function useCallAlertsPending() {
  return useSyncExternalStore(
    subscribeAlerts,
    () => typeof Notification !== "undefined" && Notification.permission === "default",
    () => false,
  );
}

/** Rings and shows the browser notification only while this call is waiting. */
export function useIncomingCallSignal(
  call: { id: string; kind: "audio" | "video" | "meeting" } | null,
  from: string,
  notify = true,
) {
  const soundOn = useCallSound();
  const granted = useSyncExternalStore(
    subscribeAlerts,
    () => typeof Notification !== "undefined" && Notification.permission === "granted",
    () => false,
  );
  const id = call?.id ?? null;
  const title = call ? from : "";
  const body = call ? `${incomingCallLabel(call.kind)} · Global Guidance\nTap to answer or decline.` : "";

  useEffect(() => {
    if (!id || !soundOn) return;
    startRingtone();
    return () => stopRingtone();
  }, [id, soundOn]);

  useEffect(() => {
    if (!id || !granted || !notify) return;
    showIncomingNotification(title, body, id);
    if (!pushState.__ggPushActive) return;
    let stopped = false;
    // Covers a push that was skipped while the portal was in use, or could not be delivered.
    const fallback = () => {
      void alertWorker().then(async (registration) => {
        if (stopped || (document.visibilityState === "visible" && document.hasFocus())) return;
        const shown = await registration?.getNotifications({ tag: id });
        if (!stopped && !shown?.length) showIncomingNotification(title, body, id, true);
      }).catch(() => undefined);
    };
    const timer = window.setTimeout(fallback, 5000);
    let later = 0;
    const soon = () => {
      window.clearTimeout(later);
      later = window.setTimeout(fallback, 300);
    };
    window.addEventListener("blur", soon);
    document.addEventListener("visibilitychange", soon);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearTimeout(later);
      window.removeEventListener("blur", soon);
      document.removeEventListener("visibilitychange", soon);
    };
  }, [id, granted, notify, title, body]);

  useEffect(() => {
    if (!id) return;
    return () => closeIncomingNotification(id);
  }, [id]);
}
