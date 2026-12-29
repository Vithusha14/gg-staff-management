import { createHmac } from "node:crypto";

export type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

export type IceConfig = {
  iceServers: IceServer[];
  /** True only when a TURN server is configured on the server. */
  turnConfigured: boolean;
};

const DEFAULT_STUN = "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun.cloudflare.com:3478";

function list(value: string | undefined) {
  return (value || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function ttlOf(env: NodeJS.ProcessEnv) {
  return Math.min(Math.max(Number(env.GG_CONNECT_TURN_TTL_SECONDS || 14400) || 14400, 600), 86400);
}

/**
 * TURN stays on the server. Configure one of:
 * - GG_CONNECT_CLOUDFLARE_TURN_KEY_ID and GG_CONNECT_CLOUDFLARE_TURN_API_TOKEN
 * - GG_CONNECT_METERED_DOMAIN and GG_CONNECT_METERED_API_KEY
 * - GG_CONNECT_TURN_URLS with GG_CONNECT_TURN_SECRET (coturn use-auth-secret)
 * - GG_CONNECT_TURN_URLS with GG_CONNECT_TURN_USERNAME and GG_CONNECT_TURN_CREDENTIAL
 * GG_CONNECT_STUN_URLS overrides the default STUN servers.
 * GG_CONNECT_TURN_TTL_SECONDS defaults to 14400.
 */
export function buildIceConfig(env: NodeJS.ProcessEnv = process.env): IceConfig {
  const stun = list(env.GG_CONNECT_STUN_URLS || DEFAULT_STUN);
  const iceServers: IceServer[] = [{ urls: stun.length === 1 ? stun[0] : stun }];
  const turnUrls = list(env.GG_CONNECT_TURN_URLS);
  if (turnUrls.length === 0) return { iceServers, turnConfigured: false };
  const urls = turnUrls.length === 1 ? turnUrls[0] : turnUrls;

  const secret = env.GG_CONNECT_TURN_SECRET?.trim();
  if (secret) {
    const username = `${Math.floor(Date.now() / 1000) + ttlOf(env)}:ggconnect`;
    const credential = createHmac("sha1", secret).update(username).digest("base64");
    iceServers.push({ urls, username, credential });
    return { iceServers, turnConfigured: true };
  }

  const username = env.GG_CONNECT_TURN_USERNAME?.trim();
  const credential = env.GG_CONNECT_TURN_CREDENTIAL?.trim();
  if (username && credential) {
    iceServers.push({ urls, username, credential });
    return { iceServers, turnConfigured: true };
  }
  return { iceServers, turnConfigured: false };
}

function cleanServers(value: unknown): IceServer[] {
  const items = Array.isArray(value) ? value : value ? [value] : [];
  return items.flatMap((item: Partial<IceServer>) => {
    const urls = (Array.isArray(item?.urls) ? item.urls : [item?.urls])
      .filter((url): url is string => typeof url === "string" && /^(stun|turns?):/i.test(url) && !/:53(\?|$)/.test(url));
    if (!urls.length) return [];
    return [{ urls, ...(item.username && item.credential ? { username: item.username, credential: item.credential } : {}) }];
  });
}

async function hostedTurn(env: NodeJS.ProcessEnv): Promise<IceServer[]> {
  const keyId = env.GG_CONNECT_CLOUDFLARE_TURN_KEY_ID?.trim();
  const token = env.GG_CONNECT_CLOUDFLARE_TURN_API_TOKEN?.trim();
  if (keyId && token) {
    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: ttlOf(env) }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error(`cloudflare ${response.status}`);
    return cleanServers(((await response.json()) as { iceServers?: unknown }).iceServers);
  }

  const domain = env.GG_CONNECT_METERED_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const apiKey = env.GG_CONNECT_METERED_API_KEY?.trim();
  if (domain && apiKey && /^[a-z0-9-]+\.metered\.live$/i.test(domain)) {
    const response = await fetch(`https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error(`metered ${response.status}`);
    return cleanServers(await response.json());
  }
  return [];
}

let cached: { config: IceConfig; until: number } | null = null;
let pending: Promise<IceConfig> | null = null;

/** Call connection servers, including a hosted TURN relay when one is configured. */
export async function loadIceConfig(): Promise<IceConfig> {
  const env = process.env;
  const hosted = (env.GG_CONNECT_CLOUDFLARE_TURN_KEY_ID && env.GG_CONNECT_CLOUDFLARE_TURN_API_TOKEN)
    || (env.GG_CONNECT_METERED_DOMAIN && env.GG_CONNECT_METERED_API_KEY);
  if (!hosted) return buildIceConfig(env);
  if (cached && cached.until > Date.now()) return cached.config;
  pending ??= (async () => {
    const base = buildIceConfig(env);
    try {
      const servers = await hostedTurn(env);
      if (servers.some((server) => server.username)) {
        const config = { iceServers: [...base.iceServers, ...servers], turnConfigured: true };
        cached = { config, until: Date.now() + Math.min(ttlOf(env) * 500, 30 * 60_000) };
        return config;
      }
    } catch (cause) {
      console.error("TURN credentials could not be loaded.", cause instanceof Error ? cause.message : "unknown");
    }
    cached = { config: base, until: Date.now() + 30_000 };
    return base;
  })().finally(() => {
    pending = null;
  });
  return pending;
}
