import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { sendNotification } from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

type Device = { id: string; endpoint: string; p256dh: string; auth: string };
type PushJob = {
  callId: string;
  channelId: string;
  kind: "audio" | "video" | "meeting";
  meetingTitle: string | null;
  secondsLeft: number;
  pushes: { userId: string; kind: "incoming" | "missed"; from: string; devices: Device[] }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUSH_HOST = /^(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|([a-z0-9-]+\.)+push\.apple\.com)$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function pushKeys() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: pushSubject() };
}

function pushSubject() {
  const chosen = process.env.VAPID_SUBJECT?.trim();
  if (chosen && /^(https:\/\/|mailto:)/.test(chosen)) return chosen;
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (site?.startsWith("https://")) return new URL(site).origin;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://supabase.com").origin;
}

function allowedEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username && PUSH_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

function sign(body: string, key: string) {
  return createHmac("sha256", `gg-connect-push:${key}`).update(body).digest("base64url");
}

/** Lets the background alert check or decline this one call for this one person. */
function callToken(callId: string, userId: string, key: string) {
  const body = `${callId}.${userId}.${Math.floor(Date.now() / 1000) + 180}`;
  return `${body}.${sign(body, key)}`;
}

export function readCallToken(token: unknown) {
  const keys = pushKeys();
  if (!keys || typeof token !== "string" || token.length > 200) return null;
  const [callId, userId, expires, signature] = token.split(".");
  if (!isUuid(callId) || !isUuid(userId) || !/^\d+$/.test(expires ?? "") || !signature) return null;
  if (Number(expires) < Date.now() / 1000) return null;
  const expected = Buffer.from(sign(`${callId}.${userId}.${expires}`, keys.privateKey));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { callId, userId };
}

/** Sends whichever incoming or missed alerts are due for this call. */
export async function syncCallPushes(callId: string) {
  const keys = pushKeys();
  const admin = createAdminClient();
  if (!keys || !admin) return;
  const { data, error } = await admin.rpc("chat_claim_call_pushes", { target: callId });
  if (error) console.error("GG Connect push lookup failed.", error.code ?? "unknown");
  if (error || !data) return;
  const job = data as PushJob;
  const expired: string[] = [];
  const sends = job.pushes.flatMap((push) => {
    const incoming = push.kind === "incoming";
    const payload = JSON.stringify({
      type: push.kind,
      callId: job.callId,
      channelId: job.channelId,
      kind: job.kind,
      from: push.from,
      meetingTitle: job.meetingTitle,
      secondsLeft: job.secondsLeft,
      token: incoming ? callToken(job.callId, push.userId, keys.privateKey) : undefined,
    });
    return push.devices.filter((device) => allowedEndpoint(device.endpoint)).map(async (device) => {
      try {
        await sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          payload,
          {
            vapidDetails: keys,
            TTL: incoming ? Math.max(5, job.secondsLeft) : 3600,
            urgency: incoming ? "high" : "normal",
            topic: job.callId.replace(/-/g, ""),
            timeout: 8000,
          },
        );
      } catch (cause) {
        const status = (cause as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) expired.push(device.id);
        else console.error("GG Connect push failed.", status ?? "unknown");
      }
    });
  });
  await Promise.all(sends);
  if (expired.length) await admin.from("chat_push_subscriptions").delete().in("id", expired);
}

/** Sends a sample alert to one of this user's own devices. */
export async function sendTestPush(userId: string, endpoint: string) {
  const keys = pushKeys();
  const admin = createAdminClient();
  if (!keys || !admin || !allowedEndpoint(endpoint)) return false;
  const { data } = await admin
    .from("chat_push_subscriptions")
    .select("endpoint, p256dh, auth_key")
    .eq("user_id", userId)
    .eq("endpoint", endpoint)
    .maybeSingle();
  if (!data) return false;
  try {
    await sendNotification(
      { endpoint: data.endpoint, keys: { p256dh: data.p256dh, auth: data.auth_key } },
      JSON.stringify({ type: "test" }),
      { vapidDetails: keys, TTL: 60, urgency: "high", timeout: 8000 },
    );
    return true;
  } catch (cause) {
    console.error("GG Connect test push failed.", (cause as { statusCode?: number }).statusCode ?? "unknown");
    return false;
  }
}

export async function pushCallState(callId: string, userId: string, decline: boolean) {
  const admin = createAdminClient();
  if (!admin) return "done";
  const { data, error } = await admin.rpc("chat_push_call_state", { target: callId, person: userId, decline });
  if (error) return null;
  return data === "ringing" || data === "missed" ? data : "done";
}
