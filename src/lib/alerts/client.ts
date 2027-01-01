import { alertWorker, brandedNotification, unlockCallSound } from "@/lib/connect/ringtone";

const SOUND_KEY = "gg-portal-alert-sound";

export function alertSoundEnabled() {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function playAlertSound() {
  if (!alertSoundEnabled()) return;
  try {
    unlockCallSound();
    const AudioCtor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    const now = ctx.currentTime;
    const notes = [784, 988, 1174];
    notes.forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      const start = now + index * 0.12;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
    window.setTimeout(() => void ctx.close(), 900);
  } catch {
    // Browsers block sound until the person has clicked the page.
  }
}

function safeHref(href: string | null) {
  if (!href || !href.startsWith("/") || href.startsWith("//")) return "/";
  return href;
}

export async function showPortalBrowserAlert(title: string, body: string, tag: string, href: string | null) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const options = {
    ...brandedNotification(),
    body,
    tag,
    renotify: true,
    data: { alert: true, href: safeHref(href) },
  };
  try {
    const registration = await alertWorker();
    if (registration) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    // Fall through to the page notification.
  }
  try {
    const note = new Notification(title, options);
    note.onclick = () => {
      window.focus();
      if (href) window.location.assign(safeHref(href));
      note.close();
    };
  } catch {
    // The in-app popup still appears when this tab is visible again.
  }
}
