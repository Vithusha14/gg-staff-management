import type { MonitoringStatus } from "@/lib/monitoring/policy";

export async function liveCall<T>(body: Record<string, unknown>, keepalive = false) {
  try {
    const response = await fetch("/api/monitoring/live", { method: "POST", cache: "no-store", keepalive, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    return { ok: response.ok && Boolean(data), status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** Waits for connection candidates so a single offer and answer are enough. */
export async function gathered(peer: RTCPeerConnection, wait = 3_000) {
  if (peer.iceGatheringState !== "complete") {
    await new Promise<void>((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        peer.removeEventListener("icegatheringstatechange", check);
        resolve();
      };
      const check = () => {
        if (peer.iceGatheringState === "complete") done();
      };
      const timer = window.setTimeout(done, wait);
      peer.addEventListener("icegatheringstatechange", check);
    });
  }
  return peer.localDescription?.sdp ?? "";
}

export async function snapshot(video: HTMLVideoElement, maxWidth: number, quality: number) {
  if (video.paused) await video.play().catch(() => undefined);
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const scale = Math.min(1, maxWidth / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

async function base64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

type SharerSession = { id: string; offered: boolean; answer: string | null; relay: boolean };

/** Streams the shared screen to admins who asked to watch it. */
export function shareLive(track: MediaStreamTrack, video: HTMLVideoElement, isHidden: () => boolean, onStopped: (status: MonitoringStatus) => void) {
  const peers = new Map<string, RTCPeerConnection>();
  const outflow = track.clone();
  const raw = track.getSettings().displaySurface ?? "unknown";
  const surface = ["monitor", "window", "browser"].includes(raw) ? raw : "unknown";
  outflow.contentHint = "detail";
  let stopped = false;
  let timer = 0;
  let relayTimer = 0;
  let relaying = false;
  let failures = 0;
  let fast = false;

  const applyHidden = () => {
    const hidden = isHidden();
    outflow.enabled = !hidden;
    return hidden;
  };
  const hiddenTimer = window.setInterval(applyHidden, 250);
  applyHidden();

  function pace(watched: boolean) {
    if (watched === fast) return;
    fast = watched;
    void track.applyConstraints({ frameRate: { ideal: watched ? 10 : 2, max: watched ? 12 : 3 } }).catch(() => undefined);
  }

  function drop(id: string) {
    peers.get(id)?.close();
    peers.delete(id);
  }

  async function relayLoop() {
    if (stopped || !relaying) return;
    if (!applyHidden()) {
      let blob = await snapshot(video, 1280, 0.5).catch(() => null);
      if (blob && blob.size >= 290_000) blob = await snapshot(video, 960, 0.35).catch(() => null);
      if (blob && !stopped && !isHidden() && blob.size < 290_000) await liveCall({ action: "frame", frame: await base64(blob) });
    }
    if (!stopped && relaying) relayTimer = window.setTimeout(() => void relayLoop(), 1_000);
  }

  function setRelay(on: boolean) {
    if (on === relaying) return;
    relaying = on;
    window.clearTimeout(relayTimer);
    if (on) void relayLoop();
  }

  async function offer(id: string, iceServers: RTCIceServer[]) {
    const peer = new RTCPeerConnection({ iceServers });
    peers.set(id, peer);
    peer.addTransceiver(outflow, { direction: "sendonly", streams: [new MediaStream([outflow])], sendEncodings: [{ maxBitrate: 2_000_000, maxFramerate: 10 }] });
    await peer.setLocalDescription(await peer.createOffer());
    const sdp = await gathered(peer);
    if (stopped || peers.get(id) !== peer) return;
    const result = await liveCall<{ ok: boolean }>({ action: "offer", id, sdp });
    if (!result.data?.ok) drop(id);
  }

  async function tick() {
    if (stopped) return;
    const result = await liveCall<{ sessions: SharerSession[]; iceServers?: RTCIceServer[]; off?: boolean; status?: MonitoringStatus }>({ action: "sync", hidden: applyHidden(), surface });
    if (stopped) return;
    if (result.data?.off && result.data.status) {
      onStopped(result.data.status);
      return;
    }
    const sessions = result.data?.sessions;
    failures = result.ok ? 0 : failures + 1;
    if (failures >= 3) {
      for (const id of [...peers.keys()]) drop(id);
      setRelay(false);
    }
    if (result.ok && sessions) {
      const open = new Set(sessions.filter((session) => !session.relay).map((session) => session.id));
      for (const id of [...peers.keys()]) if (!open.has(id)) drop(id);
      pace(sessions.length > 0);
      setRelay(sessions.some((session) => session.relay));
      for (const session of sessions) {
        if (session.relay) continue;
        const peer = peers.get(session.id);
        if (!session.offered && !peer) void offer(session.id, result.data?.iceServers ?? []).catch(() => drop(session.id));
        if (peer && session.answer && peer.signalingState === "have-local-offer") {
          void peer.setRemoteDescription({ type: "answer", sdp: session.answer }).catch(() => drop(session.id));
        }
      }
    }
    const negotiating = [...peers.values()].some((peer) => peer.connectionState !== "connected");
    timer = window.setTimeout(() => void tick(), failures ? 8_000 : negotiating ? 1_000 : relaying ? 3_000 : 5_000);
  }
  void tick();

  return () => {
    stopped = true;
    setRelay(false);
    window.clearTimeout(timer);
    window.clearInterval(hiddenTimer);
    void liveCall({ action: "end" }, true);
    peers.forEach((peer) => peer.close());
    peers.clear();
    outflow.stop();
  };
}
