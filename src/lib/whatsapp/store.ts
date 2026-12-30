import "server-only";

import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptWhatsAppToken } from "@/lib/whatsapp/token-crypto";
import { downloadMediaBytes, getMediaUrl } from "@/lib/whatsapp/graph";

export type WhatsAppAdmin = NonNullable<ReturnType<typeof createAdminClient>>;

export function webhookEventKey(raw: string, extra = "") {
  return createHash("sha256").update(`${extra}:${raw}`).digest("hex");
}

export function customerKey(phone?: string | null, bsuid?: string | null) {
  const digits = phone?.replace(/\D/g, "") || "";
  if (digits) return `phone:${digits}`;
  if (bsuid?.trim()) return `bsuid:${bsuid.trim()}`;
  return null;
}

export function previewFor(type: string, body?: string | null, caption?: string | null) {
  const text = body?.trim() || caption?.trim();
  if (text) return text.slice(0, 180);
  if (type === "image") return "Photo";
  if (type === "video") return "Video";
  if (type === "audio") return "Audio";
  if (type === "document") return "Document";
  if (type === "sticker") return "Sticker";
  if (type === "location") return "Location";
  if (type === "contacts") return "Contact";
  if (type === "media_placeholder") return "Media from an earlier chat";
  if (type === "unsupported") return "Unsupported message";
  return type || "Message";
}

export async function loadAccountByPhoneNumberId(admin: WhatsAppAdmin, phoneNumberId: string) {
  const { data } = await admin
    .from("comm_whatsapp_accounts")
    .select("id, staff_id, phone_number_id, waba_id, display_phone_number, status")
    .eq("phone_number_id", phoneNumberId)
    .maybeSingle();
  return data as {
    id: string;
    staff_id: string;
    phone_number_id: string;
    waba_id: string;
    display_phone_number: string | null;
    status: string;
  } | null;
}

export async function loadAccountToken(admin: WhatsAppAdmin, accountId: string) {
  const { data } = await admin
    .from("comm_whatsapp_account_secrets")
    .select("access_token_encrypted")
    .eq("account_id", accountId)
    .maybeSingle();
  const encrypted = (data as { access_token_encrypted?: string } | null)?.access_token_encrypted;
  return encrypted ? decryptWhatsAppToken(encrypted) : null;
}

export async function upsertContact(
  admin: WhatsAppAdmin,
  accountId: string,
  input: { phone?: string | null; bsuid?: string | null; name?: string | null },
) {
  const key = customerKey(input.phone, input.bsuid);
  if (!key) return null;
  const phone = input.phone?.replace(/\D/g, "") || null;
  const existing = await admin
    .from("comm_whatsapp_contacts")
    .select("id, display_name, lead_id")
    .eq("account_id", accountId)
    .eq("customer_key", key)
    .maybeSingle();
  if (existing.data) {
    const current = existing.data as { id: string; display_name: string | null; lead_id: string | null };
    if (input.name && input.name !== current.display_name) {
      await admin.from("comm_whatsapp_contacts").update({
        display_name: input.name,
        phone: phone ?? undefined,
        bsuid: input.bsuid ?? undefined,
        updated_at: new Date().toISOString(),
      }).eq("id", current.id);
    }
    return current.id;
  }

  let leadId: string | null = null;
  if (phone) {
    const { data: leads } = await admin.from("leads").select("id, student_phone").limit(300);
    const match = ((leads ?? []) as Array<{ id: string; student_phone: string | null }>).find((lead) => {
      const digits = lead.student_phone?.replace(/\D/g, "") ?? "";
      return digits && (digits === phone || digits.endsWith(phone) || phone.endsWith(digits));
    });
    leadId = match?.id ?? null;
  }

  const inserted = await admin.from("comm_whatsapp_contacts").insert({
    account_id: accountId,
    customer_key: key,
    phone,
    bsuid: input.bsuid ?? null,
    display_name: input.name ?? null,
    lead_id: leadId,
  }).select("id").single();
  return (inserted.data as { id: string } | null)?.id ?? null;
}

export async function upsertConversation(
  admin: WhatsAppAdmin,
  input: {
    accountId: string;
    staffId: string;
    contactId: string | null;
    customerKey: string;
    phone?: string | null;
    name?: string | null;
    preview: string;
    at: string;
    inbound: boolean;
    incrementUnread: boolean;
  },
) {
  const existing = await admin
    .from("comm_whatsapp_conversations")
    .select("id, unread_count, customer_name")
    .eq("account_id", input.accountId)
    .eq("customer_key", input.customerKey)
    .maybeSingle();
  if (existing.data) {
    const row = existing.data as { id: string; unread_count: number; customer_name: string | null };
    await admin.from("comm_whatsapp_conversations").update({
      contact_id: input.contactId,
      customer_phone: input.phone ?? undefined,
      customer_name: input.name || row.customer_name,
      last_message_preview: input.preview,
      last_message_at: input.at,
      ...(input.inbound ? { last_inbound_at: input.at } : {}),
      unread_count: input.incrementUnread ? row.unread_count + 1 : row.unread_count,
      updated_at: new Date().toISOString(),
    }).eq("id", row.id);
    return row.id;
  }
  const inserted = await admin.from("comm_whatsapp_conversations").insert({
    account_id: input.accountId,
    staff_id: input.staffId,
    contact_id: input.contactId,
    customer_key: input.customerKey,
    customer_phone: input.phone ?? null,
    customer_name: input.name ?? null,
    last_message_preview: input.preview,
    last_message_at: input.at,
    last_inbound_at: input.inbound ? input.at : null,
    unread_count: input.incrementUnread ? 1 : 0,
  }).select("id").single();
  return (inserted.data as { id: string } | null)?.id ?? null;
}

export async function insertMessageIfNew(
  admin: WhatsAppAdmin,
  row: Record<string, unknown> & { account_id: string; wa_message_id?: string | null },
) {
  if (row.wa_message_id) {
    const existing = await admin
      .from("comm_whatsapp_messages")
      .select("id")
      .eq("account_id", row.account_id)
      .eq("wa_message_id", row.wa_message_id)
      .maybeSingle();
    if (existing.data) return (existing.data as { id: string }).id;
  }
  const inserted = await admin.from("comm_whatsapp_messages").insert(row).select("id").maybeSingle();
  if (inserted.error && row.wa_message_id) {
    const again = await admin
      .from("comm_whatsapp_messages")
      .select("id")
      .eq("account_id", row.account_id)
      .eq("wa_message_id", row.wa_message_id)
      .maybeSingle();
    return (again.data as { id: string } | null)?.id ?? null;
  }
  return (inserted.data as { id: string } | null)?.id ?? null;
}

export async function storeWhatsAppMedia(admin: WhatsAppAdmin, messageId: string, accountId: string, mediaId: string) {
  const token = await loadAccountToken(admin, accountId);
  if (!token) {
    await admin.from("comm_whatsapp_messages").update({ media_status: "failed", updated_at: new Date().toISOString() }).eq("id", messageId);
    return;
  }
  try {
    const meta = await getMediaUrl(mediaId, token);
    if (!meta.url) throw new Error("Media URL missing");
    const file = await downloadMediaBytes(meta.url, token);
    if (file.bytes.byteLength > 16 * 1024 * 1024) {
      await admin.from("comm_whatsapp_messages").update({ media_status: "unavailable", updated_at: new Date().toISOString() }).eq("id", messageId);
      return;
    }
    const path = `${accountId}/${messageId}`;
    const uploaded = await admin.storage.from("comm-whatsapp-media").upload(path, file.bytes, {
      contentType: meta.mime_type || file.mime,
      upsert: true,
    });
    if (uploaded.error) throw uploaded.error;
    await admin.from("comm_whatsapp_messages").update({
      media_status: "stored",
      media_path: path,
      media_mime: meta.mime_type || file.mime,
      updated_at: new Date().toISOString(),
    }).eq("id", messageId);
  } catch {
    await admin.from("comm_whatsapp_messages").update({ media_status: "failed", updated_at: new Date().toISOString() }).eq("id", messageId);
  }
}

export function unixToIso(value: unknown) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return new Date().toISOString();
  return new Date(seconds * 1000).toISOString();
}
