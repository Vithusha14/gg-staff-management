import "server-only";

import { randomBytes } from "node:crypto";
import { GMAIL_OAUTH_SCOPES, getAllowedEmailDomains, getGmailOAuthConfig, isAllowedGmail } from "@/lib/email/config";
import { MailError } from "@/lib/email/errors";
import { decodeEntities, findPart, header, isAttachment, parseMessage, type GmailMessage } from "@/lib/email/mime";
import { decryptToken, encryptToken } from "@/lib/email/token-crypto";
import type { MailAction, MailFolder, MailThread, MailThreadSummary } from "@/lib/email/types";
import { createAdminClient } from "@/lib/supabase/admin";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export { MailError };

export function buildGmailAuthUrl(state: string): string | null {
  const { clientId, redirectUri, configured } = getGmailOAuthConfig();
  if (!configured) return null;
  const domains = getAllowedEmailDomains();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GMAIL_OAUTH_SCOPES,
    access_type: "offline",
    prompt: "consent select_account",
    ...(domains.length === 1 && !/^(gmail|googlemail)\.com$/.test(domains[0]!) ? { hd: domains[0]! } : {}),
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGmailCode(code: string) {
  const { clientId, clientSecret, redirectUri, configured } = getGmailOAuthConfig();
  if (!configured) throw new Error("Gmail OAuth is not configured.");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  const token = (await tokenRes.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
  if (!tokenRes.ok || !token.access_token) throw new Error(token.error_description || token.error || "Token exchange failed.");
  if (!token.scope?.split(" ").includes("https://www.googleapis.com/auth/gmail.modify")) {
    throw new MailError("scope");
  }

  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${token.access_token}` } });
  const profile = (await profileRes.json()) as { email?: string; verified_email?: boolean };
  const email = profile.email?.trim().toLowerCase() || "";
  if (!email || profile.verified_email === false || !isAllowedGmail(email)) {
    throw new MailError("domain");
  }

  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    expiresIn: token.expires_in ?? 3600,
    scopes: token.scope,
    email,
  };
}

export type Mailbox = { id: string; email: string; token: string };

/** Opens one of this user's own connected mailboxes. Tokens are only read on the server. */
export async function openMailbox(accountId: string, userId: string): Promise<Mailbox> {
  const admin = createAdminClient();
  if (!admin || !getGmailOAuthConfig().configured) throw new MailError("Gmail is not set up yet.", 503);
  const { data } = await admin
    .from("comm_mail_accounts")
    .select("id, email_address, access_token_encrypted, refresh_token_encrypted, token_expires_at, status")
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new MailError("Mailbox not found.", 404);
  if (data.status !== "connected") throw new MailError("Connect your Gmail account again.", 409, true);

  const mailbox = (token: string) => ({ id: String(data.id), email: String(data.email_address), token });
  const access = data.access_token_encrypted ? decryptToken(data.access_token_encrypted) : null;
  const expiresAt = data.token_expires_at ? new Date(data.token_expires_at).getTime() : 0;
  if (access && expiresAt > Date.now() + 60_000) return mailbox(access);

  const expire = async () => {
    await admin.from("comm_mail_accounts").update({ status: "error", sync_status: "needs_reauth", updated_at: new Date().toISOString() }).eq("id", accountId);
    return new MailError("Your Gmail connection expired. Connect it again.", 409, true);
  };
  const refresh = data.refresh_token_encrypted ? decryptToken(data.refresh_token_encrypted) : null;
  if (!refresh) throw await expire();

  const { clientId, clientSecret } = getGmailOAuthConfig();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: "refresh_token" }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (json.error === "invalid_grant") throw await expire();
  if (!res.ok || !json.access_token) throw new MailError("Gmail could not be reached. Try again.", 502);

  await admin
    .from("comm_mail_accounts")
    .update({
      access_token_encrypted: encryptToken(json.access_token),
      token_expires_at: new Date(Date.now() + (json.expires_in ?? 3600) * 1000).toISOString(),
      sync_status: "ok",
      updated_at: new Date().toISOString(),
    })
    .eq("id", accountId);
  return mailbox(json.access_token);
}

async function gmail<T>(box: Mailbox, path: string, init?: { method?: string; body?: unknown; upload?: { contentType: string; body: string } }): Promise<T> {
  const res = await fetch(init?.upload ? `https://gmail.googleapis.com/upload/gmail/v1/users/me${path}?uploadType=multipart` : `${API}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${box.token}`,
      ...(init?.upload ? { "Content-Type": init.upload.contentType } : init?.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.upload ? init.upload.body : init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    if (res.status === 401) throw new MailError("Your Gmail connection expired. Connect it again.", 409, true);
    if (res.status === 404) throw new MailError("That email is no longer available.", 404);
    if (res.status === 429) throw new MailError("Gmail is busy. Try again in a moment.", 429);
    console.error("Gmail request failed.", res.status);
    throw new MailError(json.error?.message || "Gmail could not complete that request.", res.status >= 500 ? 502 : 400);
  }
  return json;
}

const FOLDER_LABELS: Record<MailFolder, string | null> = {
  inbox: "INBOX",
  starred: "STARRED",
  sent: "SENT",
  drafts: "DRAFT",
  all: null,
  archived: null,
  spam: "SPAM",
  trash: "TRASH",
};

type GmailThread = { id: string; snippet?: string; messages?: GmailMessage[] };

async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return out;
}

export async function listThreads(box: Mailbox, folder: MailFolder, query: string, page?: string) {
  const params = new URLSearchParams({ maxResults: "20" });
  const label = FOLDER_LABELS[folder];
  if (label) params.set("labelIds", label);
  if (folder === "spam" || folder === "trash") params.set("includeSpamTrash", "true");
  if (folder === "archived") params.set("q", [query, "-in:inbox -in:spam -in:trash -in:drafts"].filter(Boolean).join(" "));
  else if (query) params.set("q", query);
  if (page) params.set("pageToken", page);
  const list = await gmail<{ threads?: GmailThread[]; nextPageToken?: string }>(box, `/threads?${params}`);
  const meta = "format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject";
  const threads = await inBatches(list.threads ?? [], 10, async (item) => {
    const thread = await gmail<GmailThread>(box, `/threads/${item.id}?${meta}`);
    const messages = thread.messages ?? [];
    const first = messages[0];
    const last = messages[messages.length - 1];
    if (!first || !last) return null;
    const has = (name: string) => messages.some((message) => message.labelIds?.includes(name));
    const summary: MailThreadSummary = {
      id: thread.id,
      subject: header(first.payload, "Subject") || "(no subject)",
      from: header(last.payload, "From"),
      to: header(last.payload, "To"),
      snippet: decodeEntities(item.snippet ?? last.snippet ?? ""),
      date: last.internalDate ? new Date(Number(last.internalDate)).toISOString() : null,
      count: messages.length,
      unread: has("UNREAD"),
      starred: has("STARRED"),
      hasAttachment: messages.some((message) => message.payload?.mimeType === "multipart/mixed"),
    };
    return summary;
  });
  return { threads: threads.filter((item): item is MailThreadSummary => Boolean(item)), nextPage: list.nextPageToken ?? null };
}

export async function unreadCount(box: Mailbox) {
  const label = await gmail<{ threadsUnread?: number }>(box, "/labels/INBOX");
  return label.threadsUnread ?? 0;
}

export async function getThread(box: Mailbox, id: string): Promise<MailThread> {
  const thread = await gmail<GmailThread>(box, `/threads/${id}?format=full`);
  const messages = (thread.messages ?? []).map(parseMessage);
  return { id: thread.id, subject: messages[0]?.subject ?? "(no subject)", messages };
}

export function getRawMessage(box: Mailbox, id: string) {
  return gmail<GmailMessage>(box, `/messages/${id}?format=full`);
}

export async function getAttachment(box: Mailbox, message: GmailMessage, partId: string) {
  const part = findPart(message.payload, partId);
  if (!part || !isAttachment(part)) throw new MailError("That attachment is no longer available.", 404);
  let data = part.body?.data;
  if (!data && part.body?.attachmentId) {
    data = (await gmail<{ data?: string }>(box, `/messages/${message.id}/attachments/${encodeURIComponent(part.body.attachmentId)}`)).data;
  }
  return {
    filename: part.filename ?? "attachment",
    mimeType: part.mimeType ?? "application/octet-stream",
    data: Buffer.from(data ?? "", "base64url"),
  };
}

export async function updateThread(box: Mailbox, id: string, action: MailAction) {
  const modify = (addLabelIds: string[], removeLabelIds: string[]) =>
    gmail(box, `/threads/${id}/modify`, { method: "POST", body: { addLabelIds, removeLabelIds } });
  switch (action) {
    case "read": return modify([], ["UNREAD"]);
    case "unread": return modify(["UNREAD"], []);
    case "star": return modify(["STARRED"], []);
    case "unstar": return modify([], ["STARRED"]);
    case "archive": return modify([], ["INBOX"]);
    case "inbox": return modify(["INBOX"], ["SPAM"]);
    case "spam": return modify(["SPAM"], ["INBOX"]);
    case "trash": return gmail(box, `/threads/${id}/trash`, { method: "POST" });
    case "restore": return gmail(box, `/threads/${id}/untrash`, { method: "POST" });
  }
}

function encoded(mime: string, threadId?: string) {
  return { raw: Buffer.from(mime, "utf8").toString("base64url"), ...(threadId ? { threadId } : {}) };
}

/** Larger messages go through Gmail's upload endpoint. */
function outgoing(method: string, mime: string, threadId: string | undefined, draft: boolean) {
  if (mime.length < 1024 * 1024) {
    const message = encoded(mime, threadId);
    return { method, body: draft ? { message } : message };
  }
  const meta = threadId ? { threadId } : {};
  const boundary = `gg_upload_${randomBytes(12).toString("hex")}`;
  return {
    method,
    upload: {
      contentType: `multipart/related; boundary=${boundary}`,
      body: [
        `--${boundary}`,
        "Content-Type: application/json; charset=UTF-8",
        "",
        JSON.stringify(draft ? { message: meta } : meta),
        `--${boundary}`,
        "Content-Type: message/rfc822",
        "",
        mime,
        `--${boundary}--`,
        "",
      ].join("\r\n"),
    },
  };
}

export function sendMail(box: Mailbox, mime: string, threadId?: string) {
  return gmail<{ id: string; threadId: string }>(box, "/messages/send", outgoing("POST", mime, threadId, false));
}

export async function saveDraft(box: Mailbox, mime: string, threadId?: string, draftId?: string) {
  const draft = draftId
    ? await gmail<{ id: string }>(box, `/drafts/${draftId}`, outgoing("PUT", mime, threadId, true))
    : await gmail<{ id: string }>(box, "/drafts", outgoing("POST", mime, threadId, true));
  return draft.id;
}

export async function deleteDraft(box: Mailbox, draftId: string) {
  await gmail(box, `/drafts/${draftId}`, { method: "DELETE" });
}

export async function findDraftId(box: Mailbox, messageId: string) {
  let page: string | undefined;
  for (let i = 0; i < 5; i += 1) {
    const list = await gmail<{ drafts?: { id: string; message: { id: string } }[]; nextPageToken?: string }>(
      box,
      `/drafts?maxResults=100${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`,
    );
    const found = list.drafts?.find((draft) => draft.message.id === messageId);
    if (found) return found.id;
    page = list.nextPageToken;
    if (!page) break;
  }
  return null;
}

export async function revokeMailbox(accountId: string, userId: string) {
  const admin = createAdminClient();
  if (!admin) throw new MailError("Gmail is not set up yet.", 503);
  const { data } = await admin
    .from("comm_mail_accounts")
    .select("provider, refresh_token_encrypted")
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new MailError("Mailbox not found.", 404);
  const token = data.provider === "gmail" && data.refresh_token_encrypted ? decryptToken(data.refresh_token_encrypted) : null;
  if (token) {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    }).catch(() => undefined);
  }
  const { error } = await admin
    .from("comm_mail_accounts")
    .update({
      status: "disconnected",
      access_token_encrypted: null,
      refresh_token_encrypted: null,
      token_expires_at: null,
      sync_status: "idle",
      updated_at: new Date().toISOString(),
    })
    .eq("id", accountId)
    .eq("user_id", userId);
  if (error) throw new MailError("The mailbox could not be disconnected.", 500);
}
