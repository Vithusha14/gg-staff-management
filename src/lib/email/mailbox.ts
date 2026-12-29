import "server-only";

import { ADMIN_VIEWABLE_MAIL_ROLES, getCompanyMailConfig, isCompanyMailbox } from "@/lib/email/config";
import { MailError } from "@/lib/email/errors";
import * as gmail from "@/lib/email/gmail";
import * as imap from "@/lib/email/imap";
import { buildMime, parseMessage, type GmailMessage, type OutgoingMail } from "@/lib/email/mime";
import { decryptToken, encryptToken } from "@/lib/email/token-crypto";
import type { MailAction, MailFolder, MailThread } from "@/lib/email/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type Mailbox = (gmail.Mailbox & { provider: "gmail" }) | imap.ImapMailbox;

export async function openMailbox(accountId: string, userId: string): Promise<Mailbox> {
  const admin = createAdminClient();
  if (!admin) throw new MailError("Email is not set up yet.", 503);
  const { data } = await admin
    .from("comm_mail_accounts")
    .select("id, provider, email_address, refresh_token_encrypted, status")
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new MailError("Mailbox not found.", 404);
  if (data.provider === "gmail") return { ...(await gmail.openMailbox(accountId, userId)), provider: "gmail" };
  if (data.provider !== "imap") throw new MailError("Connect your email again.", 409, true);
  if (!getCompanyMailConfig().configured) throw new MailError("Email is not set up yet.", 503);
  const password = data.status === "connected" && data.refresh_token_encrypted ? decryptToken(data.refresh_token_encrypted) : null;
  if (!password) throw new MailError("Connect your email again.", 409, true);
  return { provider: "imap", id: String(data.id), email: String(data.email_address), password };
}

/** Opens a mailbox for reading. Only admins may open someone else's, and only company mailboxes. */
export async function openReadableMailbox(accountId: string, viewer: { id: string; role: string }): Promise<Mailbox> {
  if (viewer.role !== "admin") return openMailbox(accountId, viewer.id);
  const admin = createAdminClient();
  if (!admin) throw new MailError("Email is not set up yet.", 503);
  const { data } = await admin.from("comm_mail_accounts").select("user_id, provider, email_address, status").eq("id", accountId).maybeSingle();
  if (!data) throw new MailError("Mailbox not found.", 404);
  const ownerId = String(data.user_id);
  if (ownerId === viewer.id) return openMailbox(accountId, viewer.id);
  if (!isCompanyMailbox(data.provider, data.email_address, getCompanyMailConfig().domains)) throw new MailError("Mailbox not found.", 404);
  const owner = await admin.from("profiles").select("role").eq("id", ownerId).maybeSingle();
  if (!owner.data || !ADMIN_VIEWABLE_MAIL_ROLES.includes(String(owner.data.role))) throw new MailError("Mailbox not found.", 404);
  const reconnect = new MailError("This mailbox needs to be reconnected by its owner.", 409);
  if (data.status !== "connected") throw reconnect;
  const box = await openMailbox(accountId, ownerId).catch((cause: unknown) => {
    throw cause instanceof MailError && cause.reconnect ? reconnect : cause;
  });
  if (box.provider !== "imap") throw new MailError("Mailbox not found.", 404);
  return { ...box, readOnly: true };
}

export function isReadOnlyMailbox(box: Mailbox) {
  return box.provider === "imap" && Boolean(box.readOnly);
}

function writable(box: Mailbox) {
  if (isReadOnlyMailbox(box)) throw new MailError("This mailbox is view only.", 403);
}

export async function closeMailbox(box: Mailbox) {
  if (box.provider === "imap") await imap.closeImap(box);
}

const attempts = new Map<string, number[]>();

export async function connectCompanyMailbox(userId: string, displayName: string, email: string, password: string) {
  const config = getCompanyMailConfig();
  const admin = createAdminClient();
  if (!admin || !config.configured) throw new MailError("Email is not set up yet.", 503);
  const domain = email.split("@")[1] ?? "";
  if (!config.domains.includes(domain)) throw new MailError(`Use your @${config.domains[0]} email address.`);

  // Never store a mailbox password while signed-in users could still read the token columns.
  const supabase = await createClient();
  const probe = await supabase.from("comm_mail_accounts").select("refresh_token_encrypted").limit(1);
  if (probe.error?.code !== "42501") throw new MailError("Email setup is not finished yet. Ask an admin to finish the database update.", 503);

  const now = Date.now();
  const recent = (attempts.get(userId) ?? []).filter((at) => now - at < 10 * 60 * 1000);
  if (recent.length >= 5) throw new MailError("Too many attempts. Wait 10 minutes and try again.", 429);
  attempts.set(userId, [...recent, now]);

  await imap.verifyImapLogin(email, password);
  attempts.delete(userId);
  const { data, error } = await admin
    .from("comm_mail_accounts")
    .upsert(
      {
        user_id: userId,
        provider: "imap",
        email_address: email,
        display_name: displayName,
        status: "connected",
        access_token_encrypted: null,
        refresh_token_encrypted: encryptToken(password),
        token_expires_at: null,
        scopes: null,
        sync_status: "ok",
        notes: "Connected via IMAP",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,email_address" },
    )
    .select("id")
    .single();
  if (error || !data) throw new MailError("Your mailbox could not be saved. Try again.", 500);
  return String(data.id);
}

export async function listThreads(box: Mailbox, folder: MailFolder, query: string, page?: string) {
  if (box.provider === "imap") return imap.listImapThreads(box, folder, query, page);
  const [list, unread] = await Promise.all([gmail.listThreads(box, folder, query, page), gmail.unreadCount(box).catch(() => 0)]);
  return { ...list, unread };
}

export async function getThread(box: Mailbox, id: string): Promise<MailThread & { draftId: string | null }> {
  if (box.provider === "imap") {
    const messages = (await imap.getImapThread(box, id)).map(parseMessage);
    const draft = messages.find((message) => message.draft);
    return { id, subject: messages[0]?.subject ?? "(no subject)", messages, draftId: draft?.id ?? null };
  }
  const thread = await gmail.getThread(box, id);
  const draft = thread.messages.find((message) => message.draft);
  return { ...thread, draftId: draft ? await gmail.findDraftId(box, draft.id) : null };
}

export function getRawMessage(box: Mailbox, id: string) {
  return box.provider === "imap" ? imap.getImapMessage(box, id) : gmail.getRawMessage(box, id);
}

export async function getAttachment(box: Mailbox, message: GmailMessage, partId: string) {
  return box.provider === "imap" ? imap.getImapAttachment(box, message, partId) : gmail.getAttachment(box, message, partId);
}

export async function updateThread(box: Mailbox, id: string, action: MailAction) {
  writable(box);
  if (box.provider === "imap") await imap.updateImapThread(box, id, action);
  else await gmail.updateThread(box, id, action);
}

export async function deleteDraft(box: Mailbox, draftId: string) {
  writable(box);
  if (box.provider === "imap") await imap.deleteImapDraft(box, draftId);
  else await gmail.deleteDraft(box, draftId);
}

export async function saveDraft(box: Mailbox, mail: OutgoingMail, threadId?: string, draftId?: string) {
  writable(box);
  if (box.provider === "imap") return imap.saveImapDraft(box, mail, draftId);
  return gmail.saveDraft(box, buildMime(mail), threadId, draftId);
}

export async function sendMail(box: Mailbox, mail: OutgoingMail, threadId?: string, replyTo?: string) {
  writable(box);
  if (box.provider === "imap") return imap.sendImapMail(box, mail, replyTo);
  return gmail.sendMail(box, buildMime(mail), threadId);
}

export const revokeMailbox = gmail.revokeMailbox;
