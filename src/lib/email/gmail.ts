import {
  GMAIL_OAUTH_SCOPES,
  getGmailOAuthConfig,
  isCompanyEmail,
} from "@/lib/email/config";
import { decryptToken, encryptToken } from "@/lib/email/token-crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export function buildGmailAuthUrl(state: string): string | null {
  const { clientId, redirectUri, configured } = getGmailOAuthConfig();
  if (!configured) return null;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GMAIL_OAUTH_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGmailCode(code: string): Promise<{
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  email: string;
}> {
  const { clientId, clientSecret, redirectUri, configured } = getGmailOAuthConfig();
  if (!configured) throw new Error("Gmail OAuth is not configured.");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error_description || tokenJson.error || "Token exchange failed.");
  }

  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = (await profileRes.json()) as { email?: string };
  const email = profile.email?.trim().toLowerCase() || "";
  if (!email || !isCompanyEmail(email)) {
    throw new Error(
      "Only approved company email domains can be connected (e.g. @global-guidance.com).",
    );
  }

  return {
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token ?? null,
    expiresIn: tokenJson.expires_in ?? 3600,
    email,
  };
}

async function refreshAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> {
  const { clientId, clientSecret, configured } = getGmailOAuthConfig();
  if (!configured) throw new Error("Gmail OAuth is not configured.");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || "Token refresh failed.");
  }
  return { accessToken: json.access_token, expiresIn: json.expires_in ?? 3600 };
}

export async function getValidAccessToken(client: SupabaseClient, accountId: string, userId: string): Promise<string> {
  const { data, error } = await client
    .from("comm_mail_accounts")
    .select(
      "id, user_id, access_token_encrypted, refresh_token_encrypted, token_expires_at, status",
    )
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) throw new Error("Mailbox not found.");
  if (data.status === "disconnected" || data.status === "needs_reauth") {
    throw new Error("Reconnect your company Gmail account.");
  }

  const access = data.access_token_encrypted
    ? decryptToken(data.access_token_encrypted)
    : null;
  const expiresAt = data.token_expires_at ? new Date(data.token_expires_at).getTime() : 0;
  if (access && expiresAt > Date.now() + 60_000) return access;

  const refresh = data.refresh_token_encrypted
    ? decryptToken(data.refresh_token_encrypted)
    : null;
  if (!refresh) throw new Error("Mailbox needs reconnect (missing refresh token).");

  const refreshed = await refreshAccessToken(refresh);
  const { error: persistError } = await client
    .from("comm_mail_accounts")
    .update({
      access_token_encrypted: encryptToken(refreshed.accessToken),
      token_expires_at: new Date(Date.now() + refreshed.expiresIn * 1000).toISOString(),
      status: "connected",
      sync_status: "ok",
      updated_at: new Date().toISOString(),
    })
    .eq("id", accountId);
  if (persistError) throw new Error("Refreshed mailbox token could not be stored with the current permissions.");

  return refreshed.accessToken;
}

function toBase64Url(raw: string) {
  return Buffer.from(raw, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function sendGmailMessage(opts: {
  accessToken: string;
  from: string;
  to: string;
  subject: string;
  bodyText: string;
  threadId?: string | null;
}): Promise<{ id: string; threadId: string }> {
  const lines = [
    `From: ${opts.from}`,
    `To: ${opts.to}`,
    `Subject: ${opts.subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    opts.bodyText,
  ];
  const raw = toBase64Url(lines.join("\r\n"));
  const payload: Record<string, string> = { raw };
  if (opts.threadId) payload.threadId = opts.threadId;

  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as {
    id?: string;
    threadId?: string;
    error?: { message?: string };
  };
  if (!res.ok || !json.id) {
    throw new Error(json.error?.message || "Gmail send failed.");
  }
  return { id: json.id, threadId: json.threadId || json.id };
}

export async function listGmailInbox(opts: {
  accessToken: string;
  maxResults?: number;
}): Promise<
  Array<{
    id: string;
    threadId: string;
    snippet: string;
    subject: string;
    from: string;
    to: string;
    date: string | null;
  }>
> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${opts.maxResults ?? 25}&q=${encodeURIComponent("in:inbox")}`,
    { headers: { Authorization: `Bearer ${opts.accessToken}` } },
  );
  const listJson = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
    error?: { message?: string };
  };
  if (!listRes.ok) {
    throw new Error(listJson.error?.message || "Inbox fetch failed.");
  }

  const out: Array<{
    id: string;
    threadId: string;
    snippet: string;
    subject: string;
    from: string;
    to: string;
    date: string | null;
  }> = [];

  for (const msg of listJson.messages ?? []) {
    const detailRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
      { headers: { Authorization: `Bearer ${opts.accessToken}` } },
    );
    const detail = (await detailRes.json()) as {
      id?: string;
      threadId?: string;
      snippet?: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
      internalDate?: string;
    };
    if (!detail.id) continue;
    const headers = detail.payload?.headers ?? [];
    const get = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
    out.push({
      id: detail.id,
      threadId: detail.threadId || detail.id,
      snippet: detail.snippet || "",
      subject: get("Subject") || "(no subject)",
      from: get("From"),
      to: get("To"),
      date: detail.internalDate
        ? new Date(Number(detail.internalDate)).toISOString()
        : null,
    });
  }
  return out;
}
