import { useSyncExternalStore } from "react";

const STORAGE_KEY = "gg-connect-call-sound";

let context: AudioContext | null = null;
let ringTimer: ReturnType<typeof setInterval> | null = null;
let ringNodes: OscillatorNode[] = [];
let ringAudio: HTMLAudioElement | null = null;
let armed = false;

function audioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  context ??= new AudioCtor();
  return context;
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
  stopRingtone();
  unlockCallSound();
  const ctx = audioContext();
  if (ctx) {
    void ctx.resume();
    const pulse = () => {
      if (ctx.state === "closed") return;
      tone(ctx, 440, 0, 0.16, ringNodes);
      tone(ctx, 480, 0.2, 0.16, ringNodes);
      tone(ctx, 440, 0.46, 0.16, ringNodes);
      tone(ctx, 480, 0.66, 0.16, ringNodes);
    };
    pulse();
    ringTimer = setInterval(pulse, 2200);
  }
  if (typeof Audio === "undefined") return;
  ringAudio = new Audio(ringWavUrl());
  ringAudio.loop = true;
  ringAudio.volume = 1;
  void ringAudio.play().catch(() => {
    // A later tap on the incoming-call card can start the ring.
  });
}

export function stopRingtone() {
  if (ringTimer) clearInterval(ringTimer);
  ringTimer = null;
  for (const node of ringNodes) {
    try {
      node.stop();
    } catch {
      // The oscillator already finished.
    }
  }
  ringNodes = [];
  if (ringAudio) {
    ringAudio.pause();
    if (ringAudio.src.startsWith("blob:")) URL.revokeObjectURL(ringAudio.src);
    ringAudio = null;
  }
}

export function previewCallSound() {
  unlockCallSound();
  playMissedTone();
  if (ringAudio && ringAudio.paused) void ringAudio.play().catch(() => undefined);
}

export function playMissedTone() {
  const ctx = audioContext();
  if (!ctx) return;
  void ctx.resume();
  const nodes: OscillatorNode[] = [];
  tone(ctx, 523, 0, 0.12, nodes);
  tone(ctx, 392, 0.16, 0.22, nodes);
}

export function showIncomingNotification(title: string, body: string, tag: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const note = new Notification(title, { body, tag, silent: true });
    note.onclick = () => {
      window.focus();
      window.dispatchEvent(new Event("gg-connect-open"));
      note.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker.
  }
}

export function requestCallAlerts() {
  unlockCallSound();
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    void Notification.requestPermission();
  }
}
