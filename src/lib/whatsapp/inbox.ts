import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { getWhatsAppCloudConfig, whatsappSetupGaps } from "@/lib/whatsapp/config";
import { missingWhatsAppSchema, WhatsAppAccessError } from "@/lib/whatsapp/access";
import { sendWhatsAppMedia, sendWhatsAppText, uploadWhatsAppMedia, WhatsAppGraphError } from "@/lib/whatsapp/graph";
import { loadAccountToken, previewFor } from "@/lib/whatsapp/store";
import type { WhatsAppAccountPublic, WhatsAppConversation, WhatsAppInboxSetup, WhatsAppMessage, WhatsAppSyncJob } from "@/lib/whatsapp/types";

export const BILLING_NOTE =
  "Incoming messages can sync without buying a provider. Meta test numbers can send and receive without a payment card. Production Cloud API replies from the portal need a Meta payment method after Meta’s free allowance. The portal will not add a card or send paid templates.";

export async function loadWhatsAppSetup(): Promise<WhatsAppInboxSetup> {
  const config = getWhatsAppCloudConfig();
  const supabase = await createClient();
  const probe = await supabase.from("comm_whatsapp_accounts").select("id").limit(1);
  return {
    sqlReady: !missingWhatsAppSchema(probe.error),
    signupReady: config.signupReady,
    webhookReady: config.webhookReady,
    testNumberReady: config.testNumber.ready,
    gaps: whatsappSetupGaps(),
    appId: config.appId,
    configId: config.configId,
    graphVersion: config.graphVersion,
    webhookUrl: config.webhookUrl,
    billingNote: BILLING_NOTE,
  };
}

function staffName(row: { first_name?: string | null; last_name?: string | null; full_name?: string | null } | null) {
  if (!row) return null;
  const joined = [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
  return joined || row.full_name || null;
}

export async function loadWhatsAppInbox(profile: AuthenticatedProfile, filters: { staffId?: string | null; q?: string | null }) {
  const supabase = await createClient();
  const setup = await loadWhatsAppSetup();
  if (!setup.sqlReady) {
    return { setup, accounts: [] as WhatsAppAccountPublic[], sync: [] as Array<WhatsAppSyncJob & { account_id: string }>, conversations: [] as WhatsAppConversation[] };
  }

  let accountQuery = supabase
    .from("comm_whatsapp_accounts")
    .select("id, staff_id, waba_id, phone_number_id, display_phone_number, verified_name, onboarding_type, status, last_error, connected_at, last_webhook_at");
  if (profile.role !== "admin") accountQuery = accountQuery.eq("staff_id", profile.id);
  else if (filters.staffId) accountQuery = accountQuery.eq("staff_id", filters.staffId);

  const accountsRes = await accountQuery.order("connected_at", { ascending: false });
  if (missingWhatsAppSchema(accountsRes.error)) {
    return { setup: { ...setup, sqlReady: false }, accounts: [], sync: [], conversations: [] };
  }
  const accounts = (accountsRes.data ?? []) as WhatsAppAccountPublic[];
  const staffIds = [...new Set(accounts.map((account) => account.staff_id))];
  const names = new Map<string, string>();
  if (staffIds.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, first_name, last_name").in("id", staffIds);
    for (const row of (profiles ?? []) as Array<{ id: string; first_name: string | null; last_name: string | null }>) {
      names.set(row.id, staffName(row) || "Staff");
    }
  }
  for (const account of accounts) account.staff_name = names.get(account.staff_id) ?? null;

  const accountIds = accounts.map((account) => account.id);
  let sync: Array<WhatsAppSyncJob & { account_id: string }> = [];
  if (accountIds.length) {
    const syncRes = await supabase
      .from("comm_whatsapp_sync_jobs")
      .select("account_id, sync_type, status, progress, last_error, requested_at, completed_at")
      .in("account_id", accountIds);
    sync = (syncRes.data ?? []) as Array<WhatsAppSyncJob & { account_id: string }>;
  }

  let conversationQuery = supabase
    .from("comm_whatsapp_conversations")
    .select("id, account_id, staff_id, customer_key, customer_phone, customer_name, last_message_preview, last_message_at, last_inbound_at, unread_count")
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(200);
  if (profile.role !== "admin") conversationQuery = conversationQuery.eq("staff_id", profile.id);
  else if (filters.staffId) conversationQuery = conversationQuery.eq("staff_id", filters.staffId);
  const conversationsRes = await conversationQuery;
  let conversations = ((conversationsRes.data ?? []) as WhatsAppConversation[]).map((conversation) => {
    const account = accounts.find((item) => item.id === conversation.account_id);
    return {
      ...conversation,
      staff_name: names.get(conversation.staff_id) ?? account?.staff_name ?? null,
      display_phone_number: account?.display_phone_number ?? null,
    };
  });
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    conversations = conversations.filter((conversation) =>
      [conversation.customer_name, conversation.customer_phone, conversation.last_message_preview, conversation.staff_name, conversation.display_phone_number]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }

  return { setup, accounts, sync, conversations };
}

export async function loadWhatsAppThread(profile: AuthenticatedProfile, conversationId: string) {
  const supabase = await createClient();
  const conversationRes = await supabase
    .from("comm_whatsapp_conversations")
    .select("id, account_id, staff_id, customer_key, customer_phone, customer_name, last_message_preview, last_message_at, last_inbound_at, unread_count")
    .eq("id", conversationId)
    .maybeSingle();
  if (conversationRes.error || !conversationRes.data) throw new WhatsAppAccessError("Conversation not found.", 404);
  const conversation = conversationRes.data as WhatsAppConversation;
  if (profile.role !== "admin" && conversation.staff_id !== profile.id) {
    throw new WhatsAppAccessError("You can only open conversations for your own WhatsApp number.", 403);
  }
  const accountRes = await supabase
    .from("comm_whatsapp_accounts")
    .select("id, staff_id, display_phone_number, verified_name, status")
    .eq("id", conversation.account_id)
    .maybeSingle();
  const messagesRes = await supabase
    .from("comm_whatsapp_messages")
    .select("id, conversation_id, wa_message_id, direction, source, message_type, body_text, media_mime, media_filename, media_caption, media_status, status, error_message, wa_timestamp")
    .eq("conversation_id", conversationId)
    .order("wa_timestamp", { ascending: true })
    .limit(500);

  const admin = createAdminClient();
  if (admin && conversation.unread_count > 0 && profile.role !== "admin" && conversation.staff_id === profile.id) {
    await admin.from("comm_whatsapp_conversations").update({ unread_count: 0, updated_at: new Date().toISOString() }).eq("id", conversationId).eq("staff_id", profile.id);
  }

  return {
    conversation,
    account: accountRes.data,
    messages: (messagesRes.data ?? []) as WhatsAppMessage[],
  };
}

function windowOpen(lastInboundAt: string | null) {
  if (!lastInboundAt) return false;
  return Date.now() - new Date(lastInboundAt).getTime() < 24 * 60 * 60 * 1000;
}

export async function sendWhatsAppInboxMessage(input: {
  profile: AuthenticatedProfile;
  conversationId: string;
  text?: string;
  file?: { bytes: Uint8Array; filename: string; mime: string } | null;
}) {
  const admin = createAdminClient();
  if (!admin) throw new WhatsAppAccessError("WhatsApp inbox needs the server database key.", 503);

  const conversationRes = await admin
    .from("comm_whatsapp_conversations")
    .select("id, account_id, staff_id, customer_phone, customer_key, last_inbound_at")
    .eq("id", input.conversationId)
    .maybeSingle();
  const conversation = conversationRes.data as {
    id: string;
    account_id: string;
    staff_id: string;
    customer_phone: string | null;
    customer_key: string;
    last_inbound_at: string | null;
  } | null;
  if (!conversation) throw new WhatsAppAccessError("Conversation not found.", 404);
  if (input.profile.role !== "admin" && conversation.staff_id !== input.profile.id) {
    throw new WhatsAppAccessError("You can only reply from your own WhatsApp number.", 403);
  }

  const accountRes = await admin
    .from("comm_whatsapp_accounts")
    .select("id, staff_id, phone_number_id, display_phone_number, status")
    .eq("id", conversation.account_id)
    .maybeSingle();
  const account = accountRes.data as { id: string; staff_id: string; phone_number_id: string; display_phone_number: string | null; status: string } | null;
  if (!account || account.status !== "connected") throw new WhatsAppAccessError("This WhatsApp number is not connected.", 409);
  if (account.staff_id !== conversation.staff_id) throw new WhatsAppAccessError("This conversation is not mapped to the connected staff number.", 409);

  const to = conversation.customer_phone || conversation.customer_key.replace(/^phone:/, "");
  if (!to) throw new WhatsAppAccessError("This conversation has no customer phone number.", 400);
  if (!windowOpen(conversation.last_inbound_at)) {
    throw new WhatsAppAccessError("WhatsApp only allows a free-form reply within 24 hours of the customer’s last message. Templates are not sent from this portal.", 409);
  }

  const token = await loadAccountToken(admin, account.id);
  if (!token) throw new WhatsAppAccessError("The stored WhatsApp token could not be read.", 503);

  const text = input.text?.trim() || "";
  if (!text && !input.file) throw new WhatsAppAccessError("Type a message or attach a file.", 400);

  const pending = await admin.from("comm_whatsapp_messages").insert({
    account_id: account.id,
    conversation_id: conversation.id,
    staff_id: account.staff_id,
    direction: "outbound",
    source: "portal",
    message_type: input.file ? mediaTypeFor(input.file.mime) : "text",
    body_text: text || null,
    media_filename: input.file?.filename ?? null,
    media_mime: input.file?.mime ?? null,
    media_status: input.file ? "pending" : "none",
    status: "sending",
    wa_timestamp: new Date().toISOString(),
  }).select("id").single();
  const messageId = (pending.data as { id: string } | null)?.id;
  if (!messageId) throw new WhatsAppAccessError("The reply could not be saved.", 500);

  try {
    let waId: string | null = null;
    if (input.file) {
      const type = mediaTypeFor(input.file.mime);
      const blob = new Blob([Buffer.from(input.file.bytes)], { type: input.file.mime });
      const mediaId = await uploadWhatsAppMedia(account.phone_number_id, token, blob, input.file.filename, input.file.mime);
      const sent = await sendWhatsAppMedia(account.phone_number_id, token, to, type, mediaId, text || undefined, input.file.filename);
      waId = sent.messages?.[0]?.id ?? null;
      const path = `${account.id}/${messageId}`;
      await admin.storage.from("comm-whatsapp-media").upload(path, input.file.bytes, { contentType: input.file.mime, upsert: true });
      await admin.from("comm_whatsapp_messages").update({
        wa_message_id: waId,
        media_id: mediaId,
        media_path: path,
        media_status: "stored",
        status: "sent",
        updated_at: new Date().toISOString(),
      }).eq("id", messageId);
    } else {
      const sent = await sendWhatsAppText(account.phone_number_id, token, to, text);
      waId = sent.messages?.[0]?.id ?? null;
      await admin.from("comm_whatsapp_messages").update({
        wa_message_id: waId,
        status: "sent",
        updated_at: new Date().toISOString(),
      }).eq("id", messageId);
    }

    await admin.from("comm_whatsapp_conversations").update({
      last_message_preview: previewFor(input.file ? mediaTypeFor(input.file.mime) : "text", text),
      last_message_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", conversation.id);
    await admin.from("comm_whatsapp_audit").insert({
      actor_id: input.profile.id,
      account_id: account.id,
      action: "send",
      detail: { conversation_id: conversation.id, from: account.display_phone_number, to },
    });
    return { messageId, from: account.display_phone_number };
  } catch (cause) {
    const billing = cause instanceof WhatsAppGraphError && cause.billingRequired;
    const message = cause instanceof Error ? cause.message : "WhatsApp could not send this reply.";
    await admin.from("comm_whatsapp_messages").update({
      status: "failed",
      error_message: billing ? `${message} Meta needs a payment method before this portal reply can be sent. No card was added.` : message,
      updated_at: new Date().toISOString(),
    }).eq("id", messageId);
    throw new WhatsAppAccessError(
      billing ? "Meta needs a payment method before this portal reply can be sent. No card was added." : message,
      billing ? 402 : 502,
    );
  }
}

function mediaTypeFor(mime: string): "image" | "video" | "audio" | "document" {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}

export async function loadWhatsAppMedia(profile: AuthenticatedProfile, messageId: string) {
  const supabase = await createClient();
  const messageRes = await supabase
    .from("comm_whatsapp_messages")
    .select("id, staff_id, media_path, media_mime, media_filename, media_status")
    .eq("id", messageId)
    .maybeSingle();
  const message = messageRes.data as { id: string; staff_id: string; media_path: string | null; media_mime: string | null; media_filename: string | null; media_status: string } | null;
  if (!message) throw new WhatsAppAccessError("Attachment not found.", 404);
  if (profile.role !== "admin" && message.staff_id !== profile.id) throw new WhatsAppAccessError("You cannot open this attachment.", 403);
  if (message.media_status !== "stored" || !message.media_path) throw new WhatsAppAccessError("This attachment is not available.", 404);
  const admin = createAdminClient();
  if (!admin) throw new WhatsAppAccessError("WhatsApp inbox needs the server database key.", 503);
  const downloaded = await admin.storage.from("comm-whatsapp-media").download(message.media_path);
  if (downloaded.error || !downloaded.data) throw new WhatsAppAccessError("This attachment could not be opened.", 404);
  return {
    bytes: new Uint8Array(await downloaded.data.arrayBuffer()),
    mime: message.media_mime || "application/octet-stream",
    filename: message.media_filename || "whatsapp-file",
  };
}
