"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type CommsResult =
  | { ok: true; message: string; id?: string }
  | { ok: false; message: string };

const MESSAGE_TYPES = [
  "text",
  "system",
  "whatsapp_import",
  "location",
  "screenshot",
  "webcam",
  "screen_share",
  "recording",
  "file",
  "mail",
] as const;

function refreshComms() {
  revalidatePath("/staff/communications");
  revalidatePath("/admin/communications");
  revalidatePath("/hr/communications");
  revalidatePath("/staff/documents");
  revalidatePath("/admin/documents");
  revalidatePath("/hr/documents");
  revalidatePath("/student/documents");
  revalidatePath("/student/dashboard");
}

export async function ensureDefaultChannelsAction(): Promise<CommsResult> {
  await requireAnyRole(["admin", "hr_manager", "staff"]);
  const supabase = await createClient();
  const defaults = [
    ["general", "general", "channel"],
    ["admissions", "admissions", "channel"],
    ["visa-team", "visa-team", "channel"],
    ["marketing", "marketing", "channel"],
    ["finance", "finance", "channel"],
    ["urgent-cases", "urgent-cases", "channel"],
    ["events", "events", "channel"],
    ["email-hub", "Email Hub", "mail"],
  ] as const;

  for (const [slug, name, kind] of defaults) {
    const existing = await supabase.from("comm_channels").select("id").eq("slug", slug).maybeSingle();
    if (existing.data?.id) continue;
    const { error } = await supabase.from("comm_channels").insert({ slug, name, kind });
    if (error && !/duplicate|unique/i.test(error.message)) {
      return { ok: false, message: error.message };
    }
  }
  refreshComms();
  return { ok: true, message: "Channels ready." };
}

export async function sendCommMessageAction(input: {
  channelId: string;
  body: string;
  messageType?: (typeof MESSAGE_TYPES)[number];
  meta?: Record<string, unknown>;
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      channelId: z.string().uuid(),
      body: z.string().trim().min(1).max(8000),
      messageType: z.enum(MESSAGE_TYPES).default("text"),
      meta: z.record(z.string(), z.any()).optional(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid message." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comm_messages")
    .insert({
      channel_id: parsed.data.channelId,
      author_id: actor.id,
      body: parsed.data.body,
      message_type: parsed.data.messageType,
      meta: parsed.data.meta ?? {},
    })
    .select("id")
    .single();

  if (error || !data) {
    return {
      ok: false,
      message: error?.message?.includes("relation")
        ? "Communications tables are missing. Run the SQL setup in Supabase first."
        : error?.message || "Message could not be saved.",
    };
  }

  refreshComms();
  return { ok: true, message: "Message saved.", id: data.id };
}

export async function openOrCreateDmAction(peerUserId: string): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const peer = z.string().uuid().safeParse(peerUserId);
  if (!peer.success) return { ok: false, message: "Invalid teammate." };
  if (peer.data === actor.id) return { ok: false, message: "Cannot DM yourself." };

  const supabase = await createClient();
  const ids = [actor.id, peer.data].sort();
  const slug = `dm-${ids[0].slice(0, 8)}-${ids[1].slice(0, 8)}`;

  const existing = await supabase.from("comm_channels").select("id").eq("slug", slug).maybeSingle();
  if (existing.data?.id) {
    return { ok: true, message: "DM opened.", id: existing.data.id };
  }

  const { data: channel, error } = await supabase
    .from("comm_channels")
    .insert({
      slug,
      name: "Direct message",
      kind: "dm",
      is_private: true,
      created_by: actor.id,
    })
    .select("id")
    .single();

  if (error || !channel) {
    return { ok: false, message: error?.message || "Could not create DM." };
  }

  await supabase.from("comm_channel_members").upsert([
    { channel_id: channel.id, user_id: actor.id, role: "member" },
    { channel_id: channel.id, user_id: peer.data, role: "member" },
  ]);

  refreshComms();
  return { ok: true, message: "DM created.", id: channel.id };
}

export async function connectMailAccountAction(input: {
  provider: "gmail" | "outlook" | "imap" | "webmail";
  email: string;
  displayName?: string;
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      provider: z.enum(["gmail", "outlook", "imap", "webmail"]),
      email: z.string().trim().email().max(254),
      displayName: z.string().trim().max(120).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid mailbox." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comm_mail_accounts")
    .upsert(
      {
        user_id: actor.id,
        provider: parsed.data.provider,
        email_address: parsed.data.email,
        display_name: parsed.data.displayName || null,
        status: "connected",
        notes: "Registered in portal (OAuth/IMAP sync can be wired next).",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,email_address" },
    )
    .select("id")
    .single();

  if (error || !data) {
    return {
      ok: false,
      message: error?.message?.includes("relation")
        ? "Mail tables missing. Run Communications SQL setup first."
        : error?.message || "Mailbox could not be saved.",
    };
  }

  refreshComms();
  return { ok: true, message: "Mailbox saved to database.", id: data.id };
}

export async function upsertDocumentChecklistAction(input: {
  leadId: string;
  country?: string;
  items: string[];
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid(),
      country: z.string().trim().max(100).optional(),
      items: z.array(z.string().trim().min(1).max(200)).min(1).max(40),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid checklist." };
  }

  const supabase = await createClient();
  const { data: checklist, error } = await supabase
    .from("document_checklists")
    .upsert(
      {
        lead_id: parsed.data.leadId,
        counsellor_id: actor.id,
        country: parsed.data.country || null,
        status: "collecting",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "lead_id" },
    )
    .select("id")
    .single();

  if (error || !checklist) {
    return {
      ok: false,
      message: error?.message?.includes("relation")
        ? "Documents tables missing. Run SQL setup first."
        : error?.message || "Checklist could not be saved.",
    };
  }

  await supabase.from("document_checklist_items").delete().eq("checklist_id", checklist.id);
  const rows = parsed.data.items.map((title, i) => ({
    checklist_id: checklist.id,
    title,
    status: "needed",
    sort_order: i,
  }));
  const itemsRes = await supabase.from("document_checklist_items").insert(rows);
  if (itemsRes.error) {
    return { ok: false, message: itemsRes.error.message };
  }

  refreshComms();
  return { ok: true, message: "Checklist saved.", id: checklist.id };
}

export async function updateChecklistItemStatusAction(
  itemId: string,
  status: "needed" | "received" | "verified" | "waived",
): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const supabase = await createClient();
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status,
    updated_at: now,
  };
  if (status === "received" || status === "verified") {
    patch.staff_viewed_at = now;
  }
  if (status === "verified") {
    patch.staff_verified_at = now;
  }
  const { data: item, error } = await supabase
    .from("document_checklist_items")
    .update(patch)
    .eq("id", itemId)
    .select("id, title, checklist_id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };

  if (item && (status === "received" || status === "verified")) {
    const { data: checklist } = await supabase
      .from("document_checklists")
      .select("lead_id")
      .eq("id", item.checklist_id)
      .maybeSingle();
    if (checklist?.lead_id) {
      const { data: lead } = await supabase
        .from("leads")
        .select("student_user_id, student_name")
        .eq("id", checklist.lead_id)
        .maybeSingle();
      if (lead?.student_user_id) {
        await supabase.from("notifications").insert({
          user_id: lead.student_user_id,
          created_by: actor.id,
          notification_type: "student_portal",
          title:
            status === "verified"
              ? "Document verified by counsellor"
              : "Document marked received",
          body: `${item.title} was ${status === "verified" ? "verified" : "marked received"} by your counsellor.`,
        });
      }
    }
  }

  refreshComms();
  return { ok: true, message: "Document status updated." };
}

export async function createAgreementAction(input: {
  leadId?: string;
  title: string;
  signerName?: string;
  signerEmail?: string;
  notes?: string;
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid().optional().or(z.literal("")),
      title: z.string().trim().min(1).max(200),
      signerName: z.string().trim().max(120).optional(),
      signerEmail: z.union([z.string().email(), z.literal("")]).optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid agreement." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_agreements")
    .insert({
      lead_id: parsed.data.leadId || null,
      title: parsed.data.title,
      signer_name: parsed.data.signerName || null,
      signer_email: parsed.data.signerEmail || null,
      notes: parsed.data.notes || null,
      created_by: actor.id,
      status: "sent",
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, message: error?.message || "Agreement could not be saved." };
  }
  refreshComms();
  return { ok: true, message: "Agreement saved.", id: data.id };
}

export async function logInterviewAction(input: {
  leadId?: string;
  kind: "advisor" | "mock";
  scheduledAt?: string;
  outcome?: string;
  notes?: string;
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid().optional().or(z.literal("")),
      kind: z.enum(["advisor", "mock"]),
      scheduledAt: z.string().optional(),
      outcome: z.string().trim().max(500).optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid interview." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_interviews")
    .insert({
      lead_id: parsed.data.leadId || null,
      advisor_id: actor.id,
      kind: parsed.data.kind,
      scheduled_at: parsed.data.scheduledAt
        ? new Date(parsed.data.scheduledAt).toISOString()
        : null,
      outcome: parsed.data.outcome || null,
      notes: parsed.data.notes || null,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, message: error?.message || "Interview could not be saved." };
  }
  refreshComms();
  return { ok: true, message: "Interview logged.", id: data.id };
}
