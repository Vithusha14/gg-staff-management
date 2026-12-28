import { useEffect, useSyncExternalStore } from "react";
import { getBrowserDelegationAuth } from "@/lib/supabase/client";
import { alertWorker, setPushActive } from "@/lib/connect/ringtone";

export type PushStatus = "unavailable" | "off" | "on" | "install" | "blocked" | "failed";

const OFF_KEY = "gg-connect-push-off";
const store = globalThis as typeof globalThis & { __ggPush?: { status: PushStatus; userId: string | null; busy: Promise<void> | null } };
const push = (store.__ggPush ??= { status: "unavailable", userId: null, busy: null });

function setStatus(status: PushStatus) {
  setPushActive(status === "on");
  if (push.status === status) return;
  push.status = status;
  window.dispatchEvent(new Event("gg-connect-push"));
}

function turnedOff() {
  try {
    return window.localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberOff(off: boolean) {
  try {
    if (off) window.localStorage.setItem(OFF_KEY, "1");
    else window.localStorage.removeItem(OFF_KEY);
  } catch {
    // The choice lasts for this page only.
  }
}

function supported() {
  return window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";
}

function needsInstall() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && !window.matchMedia("(display-mode: standalone)").matches && !(navigator as Navigator & { standalone?: boolean }).standalone;
}

function keyBytes(key: string) {
  const padded = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function sameKey(subscription: PushSubscription, key: Uint8Array) {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

async function removeDevice(subscription: PushSubscription) {
  await fetch("/api/connect/push/subscription", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => undefined);
}

async function register(userId: string) {
  const delegation = await getBrowserDelegationAuth();
  if (delegation.active || delegation.required) return setStatus("unavailable");
  const response = await fetch("/api/connect/push/subscription", { cache: "no-store" });
  if (!response.ok) return setStatus("unavailable");
  const config = (await response.json()) as { publicKey?: string | null; userId?: string };
  if (!config.publicKey || config.userId !== userId) return setStatus("unavailable");
  if (!supported()) return setStatus(needsInstall() ? "install" : "unavailable");
  if (Notification.permission === "denied") return setStatus("blocked");
  if (Notification.permission !== "granted" || turnedOff()) return setStatus("off");

  try {
    const registration = await alertWorker();
    if (!registration) return setStatus("failed");
    const key = keyBytes(config.publicKey);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameKey(subscription, key)) {
      await removeDevice(subscription);
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const saved = await fetch("/api/connect/push/subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...subscription.toJSON() }),
    });
    setStatus(saved.ok ? "on" : "failed");
  } catch {
    setStatus("failed");
  }
}

function sync(userId: string) {
  push.userId = userId;
  push.busy ??= register(userId)
    .catch(() => setStatus("unavailable"))
    .finally(() => {
      push.busy = null;
    });
  return push.busy;
}

/** Keeps this browser registered for call alerts while the user is signed in. */
export function useCallPushRegistration(userId: string) {
  useEffect(() => {
    void alertWorker();
    void sync(userId);
    const refresh = () => {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") rememberOff(false);
      void Promise.resolve(push.busy).then(() => sync(userId));
    };
    const retry = () => {
      if (push.status === "failed" || (push.status === "off" && !turnedOff() && Notification.permission === "granted")) void sync(userId);
    };
    const timer = window.setInterval(retry, 60_000);
    window.addEventListener("gg-connect-alerts", refresh);
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("gg-connect-alerts", refresh);
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
    };
  }, [userId]);
}

export async function setCallPush(enabled: boolean) {
  const userId = push.userId;
  if (!userId) return;
  if (enabled) {
    rememberOff(false);
    if (Notification.permission === "default") {
      const permission = await Notification.requestPermission();
      window.dispatchEvent(new Event("gg-connect-alerts"));
      if (permission !== "granted") return setStatus(permission === "denied" ? "blocked" : "off");
    }
    await push.busy;
    await sync(userId);
    return;
  }
  rememberOff(true);
  await push.busy;
  const registration = await alertWorker();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await removeDevice(subscription);
    await subscription.unsubscribe().catch(() => false);
  }
  setStatus("off");
}

function subscribe(onChange: () => void) {
  window.addEventListener("gg-connect-push", onChange);
  return () => window.removeEventListener("gg-connect-push", onChange);
}

export function useCallPush() {
  return useSyncExternalStore(subscribe, () => push.status, () => "unavailable" as PushStatus);
}

/** Asks the server to send any incoming or missed call alerts that are due. */
export function syncCallAlerts(callId: string) {
  const send = () => fetch("/api/connect/push/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callId }),
    keepalive: true,
  }).then((response) => response.status < 500, () => false);
  void send().then((ok) => {
    if (!ok) window.setTimeout(() => void send(), 2000);
  });
}

/** Sends a sample alert to this browser. */
export async function testCallPush() {
  try {
    const registration = await alertWorker();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return false;
    const response = await fetch("/api/connect/push/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
