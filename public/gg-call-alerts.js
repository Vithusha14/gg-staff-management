// Shows GG Connect call notifications, including when the portal is closed.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const watching = new Set();
const agent = self.navigator.userAgent || "";
// Safari stops delivering pushes that do not show a notification.
const alwaysShow = /Safari/.test(agent) && !/Chrome|Chromium|Edg|Firefox/.test(agent);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function asset(path) {
  return new URL(path, self.location.origin).href;
}

function branding() {
  return {
    icon: asset("/brand/gg-mark-dark.png"),
    badge: asset("/brand/gg-mark-dark.png"),
    image: asset("/brand/gg-call-notification.png"),
    timestamp: Date.now(),
  };
}

function callName(kind) {
  return kind === "video" ? "video call" : kind === "meeting" ? "meeting" : "audio call";
}

function details(push, type) {
  return {
    push: type,
    callId: push.callId,
    channelId: push.channelId,
    kind: push.kind,
    from: push.from,
    token: type === "incoming" ? push.token : undefined,
  };
}

async function portalWindows() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return windows.filter((client) => {
    const url = new URL(client.url);
    return url.origin === self.location.origin && !/^\/(login|auth)(\/|$)/.test(url.pathname);
  });
}

async function portalInUse() {
  if (alwaysShow) return false;
  return (await portalWindows()).some((client) => client.focused && client.visibilityState === "visible");
}

function showIncoming(push) {
  const label = `Incoming ${callName(push.kind)} · Global Guidance`;
  const meeting = push.kind === "meeting" && push.meetingTitle ? `${push.meetingTitle}\n` : "";
  return self.registration.showNotification(push.from, {
    ...branding(),
    body: `${meeting}${label}\nTap to answer or decline.`,
    tag: push.callId,
    renotify: true,
    requireInteraction: true,
    vibrate: [400, 200, 400, 200, 400],
    actions: [
      { action: "answer", title: "Answer" },
      { action: "decline", title: "Decline" },
    ],
    data: details(push, "incoming"),
  });
}

function showMissed(push) {
  return self.registration.showNotification(`Missed ${callName(push.kind)}`, {
    ...branding(),
    body: `${push.from} · Global Guidance\nTap to open GG Connect.`,
    tag: push.callId,
    requireInteraction: false,
    data: details(push, "missed"),
  });
}

async function callState(token, decline = false) {
  try {
    const response = await fetch("/api/connect/push/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({ token, decline }),
    });
    if (response.status === 401) return "done";
    if (!response.ok) return null;
    return (await response.json()).state;
  } catch {
    return null;
  }
}

async function current(callId) {
  const notes = await self.registration.getNotifications({ tag: callId });
  return notes[0] || null;
}

async function watch(push) {
  if (watching.has(push.callId)) return;
  watching.add(push.callId);
  const until = Date.now() + Math.min(70, Math.max(5, Number(push.secondsLeft) || 45) + 10) * 1000;
  try {
    while (Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const note = await current(push.callId);
      if (!note || note.data?.push !== "incoming") return;
      const state = await callState(push.token);
      if (!state || state === "ringing") continue;
      const latest = await current(push.callId);
      if (!latest || latest.data?.push !== "incoming") return;
      if (state === "missed" && !(await portalInUse())) await showMissed(push);
      else latest.close();
      return;
    }
    const note = await current(push.callId);
    if (note?.data?.push === "incoming") await showMissed(push);
  } finally {
    watching.delete(push.callId);
  }
}

self.addEventListener("push", (event) => {
  let push = null;
  try {
    push = event.data ? event.data.json() : null;
  } catch {
    push = null;
  }
  if (push?.type === "test") {
    event.waitUntil(self.registration.showNotification("Call alerts are working", {
      ...branding(),
      body: "GG Connect calls will ring on this device.\nGlobal Guidance",
      tag: "gg-connect-test",
      renotify: true,
    }));
    return;
  }
  if (!push || !UUID.test(push.callId || "") || !UUID.test(push.channelId || "")) {
    event.waitUntil(self.registration.showNotification("Global Guidance", { ...branding(), body: "Open GG Connect to see your calls.", tag: "gg-connect" }));
    return;
  }
  push.from = String(push.from || "Someone").slice(0, 120);
  event.waitUntil((async () => {
    if (push.type === "missed") {
      const note = await current(push.callId);
      if (note?.data?.push === "missed" && !alwaysShow) return;
      if (await portalInUse()) {
        note?.close();
        return;
      }
      await showMissed(push);
      return;
    }
    if (await portalInUse()) return;
    await showIncoming(push);
    if (push.token) await watch(push);
  })());
});

self.addEventListener("message", (event) => {
  const alert = event.data;
  if (!alert || alert.type !== "gg-portal-alert") return;
  const href = typeof alert.href === "string" && alert.href.startsWith("/") && !alert.href.startsWith("//") ? alert.href : "/";
  event.waitUntil(self.registration.showNotification(String(alert.title || "Global Guidance").slice(0, 120), {
    ...branding(),
    body: String(alert.body || "").slice(0, 240),
    tag: String(alert.tag || "gg-portal-alert").slice(0, 120),
    renotify: true,
    requireInteraction: true,
    data: { alert: true, href },
  }));
});

self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data || {};
  event.notification.close();
  event.waitUntil((async () => {
    if (data.alert) {
      const href = typeof data.href === "string" && data.href.startsWith("/") && !data.href.startsWith("//") ? data.href : "/";
      const windows = await portalWindows();
      const open = windows[0];
      if (open) {
        await open.focus();
        if ("navigate" in open) await open.navigate(href);
        else open.postMessage({ type: "gg-portal-alert-open", href });
        return;
      }
      await self.clients.openWindow(href);
      return;
    }
    if (event.action === "decline" && data.token) {
      const state = await callState(data.token, true);
      if (state) return;
    }
    const channelId = UUID.test(data.channelId || "") ? data.channelId : null;
    const answer = event.action === "answer" && data.push === "incoming" && UUID.test(data.callId || "") ? data.callId : null;
    const windows = await portalWindows();
    const open = windows.find((client) => new URL(client.url).pathname.startsWith("/workspace/team-chat")) || windows[0];
    if (open) {
      await open.focus();
      open.postMessage({ type: "gg-connect-open", channelId, answer });
      return;
    }
    const query = new URLSearchParams();
    if (channelId) query.set("channel", channelId);
    if (answer) query.set("answer", answer);
    const search = query.toString();
    await self.clients.openWindow(`/workspace/team-chat${search ? `?${search}` : ""}`);
  })());
});
