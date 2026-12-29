import type { IceConfig } from "@/lib/connect/ice";

const FALLBACK_ICE: IceConfig = {
  iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }],
  turnConfigured: false,
};

let ice: { at: number; config: Promise<IceConfig> } | null = null;

/** Loads call connection servers once and reuses them for a few minutes. */
export function callIceConfig() {
  if (ice && Date.now() - ice.at < 5 * 60_000) return ice.config;
  const entry = {
    at: Date.now(),
    config: fetch("/api/connect/ice", { cache: "no-store", signal: AbortSignal.timeout(6000) })
      .then(async (response) => {
        const body = (await response.json()) as Partial<IceConfig>;
        if (!response.ok || !body.iceServers?.length) throw new Error("ice");
        return { iceServers: body.iceServers, turnConfigured: Boolean(body.turnConfigured) };
      })
      .catch(() => {
        if (ice === entry) ice = null;
        return FALLBACK_ICE;
      }),
  };
  ice = entry;
  return entry.config;
}

/** Asks the other side to send clear, mono speech with loss protection. */
export function tuneSpeech(sdp: string) {
  const opus = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!opus) return sdp;
  const wanted: Record<string, string> = { useinbandfec: "1", usedtx: "0", stereo: "0", "sprop-stereo": "0", maxaveragebitrate: "48000" };
  const fmtp = new RegExp(`a=fmtp:${opus} ([^\\r\\n]*)`);
  const match = fmtp.exec(sdp);
  const params = new Map((match?.[1] ?? "").split(";").filter(Boolean).map((item) => {
    const [name, value = ""] = item.trim().split("=");
    return [name, value] as const;
  }));
  for (const [name, value] of Object.entries(wanted)) params.set(name, value);
  const line = `a=fmtp:${opus} ${[...params].map(([name, value]) => `${name}=${value}`).join(";")}`;
  if (match) return sdp.replace(fmtp, line);
  return sdp.replace(new RegExp(`(a=rtpmap:${opus} [^\\r\\n]*)`), `$1\r\n${line}`);
}

/** Keeps speech ahead of video when bandwidth is limited. */
export async function prioritiseAudio(pc: RTCPeerConnection) {
  for (const transceiver of pc.getTransceivers()) {
    const sender = transceiver.sender;
    const audio = transceiver.receiver.track.kind === "audio";
    try {
      const params = sender.getParameters();
      const encoding = params.encodings?.[0];
      if (!encoding) continue;
      encoding.maxBitrate = audio ? 48_000 : 900_000;
      encoding.priority = audio ? "high" : "low";
      encoding.networkPriority = audio ? "high" : "low";
      await sender.setParameters(params);
    } catch {
      // Some browsers do not allow changing audio encoding.
    }
  }
}

export function prepareMicrophone(stream: MediaStream) {
  for (const track of stream.getAudioTracks()) {
    track.enabled = true;
    track.contentHint = "speech";
  }
}

const VOLUME_KEY = "gg-connect-call-volume";

export function savedCallVolume() {
  try {
    const value = Number(window.localStorage.getItem(VOLUME_KEY));
    return value >= 0.1 && value <= 1 ? value : 0.8;
  } catch {
    return 0.8;
  }
}

export function saveCallVolume(value: number) {
  try {
    window.localStorage.setItem(VOLUME_KEY, String(value));
  } catch {
    // The volume still applies to this call.
  }
}
