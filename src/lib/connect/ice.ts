import { createHmac } from "node:crypto";

export type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

export type IceConfig = {
  iceServers: IceServer[];
  /** True only when a TURN server was configured on the server. Public STUN alone is not enough for production. */
  turnConfigured: boolean;
};

/** Metered Open Relay static-auth endpoint. The secret stays on the server; callers receive a short-lived HMAC credential. */
const SHARED_TURN_URLS = [
  "turn:staticauth.openrelay.metered.ca:80",
  "turn:staticauth.openrelay.metered.ca:80?transport=tcp",
  "turn:staticauth.openrelay.metered.ca:443",
  "turns:staticauth.openrelay.metered.ca:443?transport=tcp",
];
const SHARED_TURN_SECRET = "openrelayprojectsecret";

/**
 * TURN stays on the server.
 * Preferred: GG_CONNECT_TURN_URLS plus GG_CONNECT_TURN_SECRET (coturn use-auth-secret).
 * The browser receives a short-lived username and HMAC credential, never the secret.
 * Static GG_CONNECT_TURN_USERNAME and GG_CONNECT_TURN_CREDENTIAL are a fallback and must not be NEXT_PUBLIC_.
 * GG_CONNECT_STUN_URLS defaults to stun:stun.l.google.com:19302.
 * GG_CONNECT_TURN_TTL_SECONDS defaults to 3600.
 * When no private TURN is set, the shared Open Relay above is used so calls are not limited to STUN.
 */
export function buildIceConfig(env: NodeJS.ProcessEnv = process.env): IceConfig {
  const stun = (env.GG_CONNECT_STUN_URLS || "stun:stun.l.google.com:19302")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const configuredTurnUrls = (env.GG_CONNECT_TURN_URLS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const turnUrls = configuredTurnUrls.length > 0 ? configuredTurnUrls : SHARED_TURN_URLS;
  const iceServers: IceServer[] = [{ urls: stun.length === 1 ? stun[0] : stun }];
  const secret = env.GG_CONNECT_TURN_SECRET?.trim() || (configuredTurnUrls.length === 0 ? SHARED_TURN_SECRET : "");
  const ttl = Math.min(Math.max(Number(env.GG_CONNECT_TURN_TTL_SECONDS || 3600) || 3600, 60), 86400);

  if (turnUrls.length > 0 && secret) {
    const expiry = Math.floor(Date.now() / 1000) + ttl;
    const username = `${expiry}:ggconnect`;
    const credential = createHmac("sha1", secret).update(username).digest("base64");
    iceServers.push({
      urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
      username,
      credential,
    });
    return { iceServers, turnConfigured: true };
  }

  const username = env.GG_CONNECT_TURN_USERNAME?.trim();
  const credential = env.GG_CONNECT_TURN_CREDENTIAL?.trim();
  if (turnUrls.length > 0 && username && credential) {
    iceServers.push({
      urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
      username,
      credential,
    });
    return { iceServers, turnConfigured: true };
  }

  return { iceServers, turnConfigured: false };
}
