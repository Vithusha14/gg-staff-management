import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWhatsAppCloudConfig } from "@/lib/whatsapp/config";
import {
  customerKey,
  insertMessageIfNew,
  loadAccountByPhoneNumberId,
  previewFor,
  storeWhatsAppMedia,
  unixToIso,
  upsertContact,
  upsertConversation,
  webhookEventKey,
  type WhatsAppAdmin,
} from "@/lib/whatsapp/store";

type Json = Record<string, unknown>;

export function verifyWhatsAppSignature(rawBody: string, header: string | null) {
  const secret = getWhatsAppCloudConfig().appSecret;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const received = header.slice("sha256=".length);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(received, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function asRecord(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function textOf(message: Json) {
  const type = String(message.type ?? "text");
  if (type === "text") return String(asRecord(message.text)?.body ?? "");
  if (type === "button") return String(asRecord(message.button)?.text ?? "");
  if (type === "interactive") {
    const interactive = asRecord(message.interactive);
    return String(asRecord(interactive?.button_reply)?.title ?? asRecord(interactive?.list_reply)?.title ?? "");
  }
  const media = asRecord(message[type]);
  return String(media?.caption ?? "");
}

function mediaOf(message: Json) {
  const type = String(message.type ?? "");
  const media = asRecord(message[type]);
  if (!media) return { id: null as string | null, mime: null as string | null, filename: null as string | null, caption: null as string | null };
  return {
    id: typeof media.id === "string" ? media.id : null,
    mime: typeof media.mime_type === "string" ? media.mime_type : null,
    filename: typeof media.filename === "string" ? media.filename : null,
    caption: typeof media.caption === "string" ? media.caption : null,
  };
}

async function saveChatMessage(
  admin: WhatsAppAdmin,
  account: { id: string; staff_id: string },
  input: {
    waMessageId?: string | null;
    direction: "inbound" | "outbound";
    source: string;
    phone?: string | null;
    bsuid?: string | null;
    name?: string | null;
    type: string;
    body?: string | null;
    mediaId?: string | null;
    mediaMime?: string | null;
    mediaFilename?: string | null;
    mediaCaption?: string | null;
    timestamp: string;
    status: string;
    incrementUnread: boolean;
  },
) {
  const key = customerKey(input.phone, input.bsuid);
  if (!key) return;
  const contactId = await upsertContact(admin, account.id, { phone: input.phone, bsuid: input.bsuid, name: input.name });
  const conversationId = await upsertConversation(admin, {
    accountId: account.id,
    staffId: account.staff_id,
    contactId,
    customerKey: key,
    phone: input.phone?.replace(/\D/g, "") || null,
    name: input.name,
    preview: previewFor(input.type, input.body, input.mediaCaption),
    at: input.timestamp,
    inbound: input.direction === "inbound",
    incrementUnread: input.incrementUnread,
  });
  if (!conversationId) return;

  const mediaPlaceholder = input.type === "media_placeholder" || (!input.mediaId && ["image", "video", "audio", "document", "sticker"].includes(input.type));
  const messageId = await insertMessageIfNew(admin, {
    account_id: account.id,
    conversation_id: conversationId,
    staff_id: account.staff_id,
    wa_message_id: input.waMessageId ?? null,
    direction: input.direction,
    source: input.source,
    message_type: input.type,
    body_text: input.body ?? null,
    media_id: input.mediaId ?? null,
    media_mime: input.mediaMime ?? null,
    media_filename: input.mediaFilename ?? null,
    media_caption: input.mediaCaption ?? null,
    media_status: input.mediaId ? "pending" : mediaPlaceholder ? "unavailable" : "none",
    status: input.status,
    wa_timestamp: input.timestamp,
  });
  if (messageId && input.mediaId) {
    await storeWhatsAppMedia(admin, messageId, account.id, input.mediaId);
  }
}

async function handleMessagesField(admin: WhatsAppAdmin, value: Json) {
  const metadata = asRecord(value.metadata);
  const phoneNumberId = String(metadata?.phone_number_id ?? "");
  const account = phoneNumberId ? await loadAccountByPhoneNumberId(admin, phoneNumberId) : null;
  if (!account) return "ignored";

  const contacts = asArray(value.contacts).map(asRecord).filter(Boolean) as Json[];
  const contactName = new Map<string, string>();
  for (const contact of contacts) {
    const waId = String(contact.wa_id ?? "");
    const name = String(asRecord(contact.profile)?.name ?? "");
    if (waId && name) contactName.set(waId, name);
  }

  for (const raw of asArray(value.messages)) {
    const message = asRecord(raw);
    if (!message) continue;
    const from = String(message.from ?? "");
    const media = mediaOf(message);
    await saveChatMessage(admin, account, {
      waMessageId: String(message.id ?? "") || null,
      direction: "inbound",
      source: "cloud_api",
      phone: from,
      name: contactName.get(from) ?? null,
      type: String(message.type ?? "text"),
      body: textOf(message),
      mediaId: media.id,
      mediaMime: media.mime,
      mediaFilename: media.filename,
      mediaCaption: media.caption,
      timestamp: unixToIso(message.timestamp),
      status: "received",
      incrementUnread: true,
    });
  }

  for (const raw of asArray(value.statuses)) {
    const status = asRecord(raw);
    if (!status?.id) continue;
    const next = String(status.status ?? "");
    const mapped = next === "read" || next === "delivered" || next === "sent" || next === "failed" ? next : null;
    if (!mapped) continue;
    const errors = asArray(status.errors).map(asRecord).filter(Boolean) as Json[];
    await admin.from("comm_whatsapp_messages").update({
      status: mapped,
      error_code: errors[0]?.code != null ? String(errors[0].code) : null,
      error_message: typeof errors[0]?.title === "string" ? errors[0].title : typeof errors[0]?.message === "string" ? errors[0].message : null,
      updated_at: new Date().toISOString(),
    }).eq("account_id", account.id).eq("wa_message_id", String(status.id));
  }

  await admin.from("comm_whatsapp_accounts").update({ last_webhook_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", account.id);
  return "processed";
}

async function handleEchoes(admin: WhatsAppAdmin, value: Json) {
  const metadata = asRecord(value.metadata);
  const phoneNumberId = String(metadata?.phone_number_id ?? "");
  const account = phoneNumberId ? await loadAccountByPhoneNumberId(admin, phoneNumberId) : null;
  if (!account) return "ignored";
  for (const raw of asArray(value.message_echoes)) {
    const message = asRecord(raw);
    if (!message) continue;
    const media = mediaOf(message);
    await saveChatMessage(admin, account, {
      waMessageId: String(message.id ?? "") || null,
      direction: "outbound",
      source: "mobile_app",
      phone: String(message.to ?? ""),
      type: String(message.type ?? "text"),
      body: textOf(message),
      mediaId: media.id,
      mediaMime: media.mime,
      mediaFilename: media.filename,
      mediaCaption: media.caption,
      timestamp: unixToIso(message.timestamp),
      status: "sent",
      incrementUnread: false,
    });
  }
  await admin.from("comm_whatsapp_accounts").update({ last_webhook_at: new Date().toISOString() }).eq("id", account.id);
  return "processed";
}

async function handleHistory(admin: WhatsAppAdmin, value: Json) {
  const metadata = asRecord(value.metadata);
  const phoneNumberId = String(metadata?.phone_number_id ?? "");
  const account = phoneNumberId ? await loadAccountByPhoneNumberId(admin, phoneNumberId) : null;
  if (!account) return "ignored";

  const errors = asArray(value.errors).map(asRecord).filter(Boolean) as Json[];
  if (errors.some((error) => Number(error.code) === 2593109)) {
    await admin.from("comm_whatsapp_sync_jobs").update({
      status: "declined",
      last_error: "This staff member declined to share WhatsApp Business app history.",
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("account_id", account.id).eq("sync_type", "history");
    return "processed";
  }

  let maxProgress = 0;
  for (const raw of asArray(value.history)) {
    const chunk = asRecord(raw);
    if (!chunk) continue;
    const chunkMeta = asRecord(chunk.metadata);
    const progress = Number(chunkMeta?.progress ?? 0);
    if (Number.isFinite(progress)) maxProgress = Math.max(maxProgress, progress);
    await admin.from("comm_whatsapp_sync_jobs").upsert({
      account_id: account.id,
      sync_type: "history",
      status: progress >= 100 ? "completed" : "in_progress",
      progress: Math.min(100, Math.max(0, progress || 0)),
      phase: Number.isFinite(Number(chunkMeta?.phase)) ? Number(chunkMeta?.phase) : null,
      chunk_order: Number.isFinite(Number(chunkMeta?.chunk_order)) ? Number(chunkMeta?.chunk_order) : null,
      updated_at: new Date().toISOString(),
      ...(progress >= 100 ? { completed_at: new Date().toISOString(), last_error: null } : {}),
    }, { onConflict: "account_id,sync_type" });

    for (const threadRaw of asArray(chunk.threads)) {
      const thread = asRecord(threadRaw);
      if (!thread) continue;
      const phone = String(thread.id ?? "");
      for (const messageRaw of asArray(thread.messages)) {
        const message = asRecord(messageRaw);
        if (!message) continue;
        const historyContext = asRecord(message.history_context);
        const fromMe = historyContext?.from_me === true || String(message.from ?? "") !== phone;
        const media = mediaOf(message);
        const type = String(message.type ?? "text");
        await saveChatMessage(admin, account, {
          waMessageId: String(message.id ?? "") || null,
          direction: fromMe ? "outbound" : "inbound",
          source: "history",
          phone,
          type,
          body: textOf(message),
          mediaId: media.id,
          mediaMime: media.mime,
          mediaFilename: media.filename,
          mediaCaption: media.caption,
          timestamp: unixToIso(message.timestamp),
          status: fromMe ? "sent" : "received",
          incrementUnread: false,
        });
      }
    }
  }

  if (maxProgress >= 100) {
    await admin.from("comm_whatsapp_sync_jobs").update({
      status: "completed",
      progress: 100,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("account_id", account.id).eq("sync_type", "history");
  }
  return "processed";
}

async function handleStateSync(admin: WhatsAppAdmin, value: Json) {
  const metadata = asRecord(value.metadata);
  const phoneNumberId = String(metadata?.phone_number_id ?? "");
  const account = phoneNumberId ? await loadAccountByPhoneNumberId(admin, phoneNumberId) : null;
  if (!account) return "ignored";
  for (const raw of asArray(value.state_sync)) {
    const item = asRecord(raw);
    const contact = asRecord(item?.contact);
    if (!contact) continue;
    if (String(item?.action ?? "add") === "remove") continue;
    await upsertContact(admin, account.id, {
      phone: String(contact.phone_number ?? ""),
      name: String(contact.full_name ?? contact.first_name ?? "") || null,
    });
  }
  await admin.from("comm_whatsapp_sync_jobs").upsert({
    account_id: account.id,
    sync_type: "contacts",
    status: "completed",
    progress: 100,
    completed_at: new Date().toISOString(),
    last_error: null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "account_id,sync_type" });
  return "processed";
}

async function handleAccountUpdate(admin: WhatsAppAdmin, value: Json, wabaId: string) {
  const event = String(value.event ?? "");
  const phoneNumberId = String(value.phone_number ?? asRecord(value.waba_info)?.phone_number_id ?? "");
  if (!phoneNumberId && !wabaId) return "ignored";
  const query = admin.from("comm_whatsapp_accounts").update({
    last_webhook_at: new Date().toISOString(),
    last_error: event && event !== "PARTNER_ADDED" ? event : null,
    updated_at: new Date().toISOString(),
  });
  if (phoneNumberId) await query.eq("phone_number_id", phoneNumberId);
  else await query.eq("waba_id", wabaId);
  return "processed";
}

export async function processWhatsAppWebhook(rawBody: string) {
  const admin = createAdminClient();
  if (!admin) throw new Error("WhatsApp inbox needs the server database key.");
  const payload = JSON.parse(rawBody) as Json;
  const entries = asArray(payload.entry).map(asRecord).filter(Boolean) as Json[];
  for (const entry of entries) {
    const wabaId = String(entry.id ?? "");
    for (const changeRaw of asArray(entry.changes)) {
      const change = asRecord(changeRaw);
      if (!change) continue;
      const field = String(change.field ?? "");
      const value = asRecord(change.value) ?? {};
      const phoneNumberId = String(asRecord(value.metadata)?.phone_number_id ?? value.phone_number ?? "");
      const eventKey = webhookEventKey(JSON.stringify(change), `${wabaId}:${field}:${phoneNumberId}`);
      const existing = await admin
        .from("comm_whatsapp_webhook_events")
        .select("status")
        .eq("event_key", eventKey)
        .maybeSingle();
      const existingStatus = (existing.data as { status?: string } | null)?.status;
      if (existingStatus === "processed" || existingStatus === "ignored") continue;
      if (!existing.data) {
        const inserted = await admin.from("comm_whatsapp_webhook_events").insert({
          event_key: eventKey,
          field,
          phone_number_id: phoneNumberId || null,
          waba_id: wabaId || null,
          payload: change,
          status: "received",
        });
        if (inserted.error) continue;
      }

      try {
        let status = "ignored";
        if (field === "messages") status = await handleMessagesField(admin, value);
        else if (field === "smb_message_echoes") status = await handleEchoes(admin, value);
        else if (field === "history") status = await handleHistory(admin, value);
        else if (field === "smb_app_state_sync") status = await handleStateSync(admin, value);
        else if (field === "account_update") status = await handleAccountUpdate(admin, value, wabaId);
        await admin.from("comm_whatsapp_webhook_events").update({
          status,
          processed_at: new Date().toISOString(),
        }).eq("event_key", eventKey);
      } catch (cause) {
        await admin.from("comm_whatsapp_webhook_events").update({
          status: "failed",
          error_message: cause instanceof Error ? cause.message : "Webhook processing failed.",
          processed_at: new Date().toISOString(),
        }).eq("event_key", eventKey);
      }
    }
  }
}
