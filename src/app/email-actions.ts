"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { getGmailOAuthConfig, isCompanyEmail } from "@/lib/email/config";
import { buildGmailAuthUrl, getValidAccessToken, listGmailInbox, sendGmailMessage } from "@/lib/email/gmail";
import { renderEmailTemplate } from "@/lib/email/templates";
import { createClient } from "@/lib/supabase/server";
import { hasDelegationContext, readDelegationStatusForRequest } from "@/lib/supabase/impersonation";

export type EmailActionResult =
  | { ok: true; message: string; id?: string; authUrl?: string }
  | { ok: false; message: string };

function refreshEmailPaths() {
  revalidatePath("/staff/communications");
  revalidatePath("/admin/communications");
  revalidatePath("/hr/communications");
  revalidatePath("/staff/leads/centre");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/hr/leads/centre");
}

export async function getGmailConnectUrlAction(): Promise<EmailActionResult> {
  if (await hasDelegationContext()) {
    const supabase = await createClient();
    await supabase.rpc("record_delegated_external_action", {
      _integration: "google_oauth", _action: "connect_blocked", _metadata: {},
    });
    return { ok: false, message: "Gmail account connections are unavailable during impersonation." };
  }
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const { configured } = getGmailOAuthConfig();
  if (!configured) {
    return {
      ok: false,
      message:
        "Gmail OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and EMAIL_TOKEN_ENCRYPTION_KEY.",
    };
  }
  const nonce = crypto.randomUUID();
  const state = Buffer.from(
    JSON.stringify({ uid: actor.id, nonce, ts: Date.now() }),
  ).toString("base64url");
  (await cookies()).set("gg_gmail_oauth_state", nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/integrations/gmail/callback",
    maxAge: 15 * 60,
  });
  const url = buildGmailAuthUrl(state);
  if (!url) return { ok: false, message: "Could not build Google OAuth URL." };
  return { ok: true, message: "Continue with Google.", authUrl: url };
}

export async function disconnectMailAccountAction(accountId: string): Promise<EmailActionResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const id = z.string().uuid().safeParse(accountId);
  if (!id.success) return { ok: false, message: "Invalid mailbox." };

  const supabase = await createClient();
  let query = supabase
    .from("comm_mail_accounts")
    .update({
      status: "disconnected",
      access_token_encrypted: null,
      refresh_token_encrypted: null,
      token_expires_at: null,
      sync_status: "needs_reauth",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id.data);

  if (actor.role !== "admin") {
    query = query.eq("user_id", actor.id);
  }

  const { error } = await query;
  if (error) return { ok: false, message: error.message };
  refreshEmailPaths();
  return { ok: true, message: "Mailbox disconnected." };
}

export async function registerMailboxNoteAction(email: string): Promise<EmailActionResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z.string().trim().email().max(254).safeParse(email);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  if (!isCompanyEmail(parsed.data)) {
    return {
      ok: false,
      message: "Only approved company domains can be registered (e.g. @global-guidance.com).",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comm_mail_accounts")
    .upsert(
      {
        user_id: actor.id,
        provider: "gmail",
        email_address: parsed.data.toLowerCase(),
        display_name: actor.fullName,
        status: "pending",
        notes: "Registered - complete Google OAuth to send and sync mail.",
        sync_status: "needs_reauth",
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
        ? "Mail tables missing. Apply the company email migration."
        : error?.message || "Could not save mailbox.",
    };
  }
  refreshEmailPaths();
  return { ok: true, message: "Mailbox registered. Connect Google to activate.", id: data.id };
}

export async function sendLeadEmailAction(input: {
  leadId: string;
  accountId: string;
  subject: string;
  body: string;
  templateId?: string | null;
}): Promise<EmailActionResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid(),
      accountId: z.string().uuid(),
      subject: z.string().trim().min(1).max(500),
      body: z.string().trim().min(1).max(20000),
      templateId: z.string().uuid().nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid email." };
  }

  const supabase = await createClient();
  let leadQuery = supabase
    .from("leads")
    .select("id, student_name, student_email, assigned_to")
    .eq("id", parsed.data.leadId);
  if (actor.role === "staff") {
    leadQuery = leadQuery.eq("assigned_to", actor.id);
  }
  const { data: lead, error: leadError } = await leadQuery.maybeSingle();
  if (leadError || !lead) {
    return { ok: false, message: "Lead not found or not accessible." };
  }
  const to = String(lead.student_email ?? "").trim();
  if (!to || !z.string().email().safeParse(to).success) {
    return { ok: false, message: "This lead does not have a valid email address." };
  }

  const { data: account } = await supabase
    .from("comm_mail_accounts")
    .select("id, email_address, status, user_id")
    .eq("id", parsed.data.accountId)
    .eq("user_id", actor.id)
    .maybeSingle();

  if (!account) return { ok: false, message: "Connect your company Gmail account first." };
  if (account.status !== "connected") {
    return { ok: false, message: "Mailbox is not connected. Complete Google OAuth first." };
  }

  let subject = parsed.data.subject;
  let body = parsed.data.body;
  if (parsed.data.templateId) {
    const { data: template } = await supabase
      .from("comm_email_templates")
      .select("subject, body")
      .eq("id", parsed.data.templateId)
      .maybeSingle();
    if (template) {
      subject = renderEmailTemplate(template.subject, {
        lead_name: lead.student_name,
        staff_name: actor.fullName,
        lead_email: to,
      });
      body = renderEmailTemplate(template.body, {
        lead_name: lead.student_name,
        staff_name: actor.fullName,
        lead_email: to,
      });
    }
  }

  const draftInsert = await supabase
    .from("comm_email_messages")
    .insert({
      email_account_id: account.id,
      staff_id: actor.id,
      lead_id: lead.id,
      direction: "sent",
      status: "sending",
      sender: account.email_address,
      recipient: to,
      subject,
      body_text: body,
      snippet: body.slice(0, 160),
    })
    .select("id")
    .single();

  if (draftInsert.error || !draftInsert.data) {
    return {
      ok: false,
      message: draftInsert.error?.message?.includes("relation")
        ? "Apply the company email migration before sending."
        : draftInsert.error?.message || "Could not create email record.",
    };
  }

  try {
    const delegated = await readDelegationStatusForRequest();
    if (delegated.active) {
      const { error: auditError } = await supabase.rpc("record_delegated_external_action", {
        _integration: "gmail",
        _action: "send_requested",
        _metadata: { message_record_id: draftInsert.data.id },
      });
      if (auditError) {
        await supabase.from("comm_email_messages").update({ status: "failed" }).eq("id", draftInsert.data.id);
        return { ok: false, message: "The delegated action could not be audited, so the email was not sent." };
      }
    }
    const accessToken = await getValidAccessToken(supabase, account.id, actor.id);
    const sent = await sendGmailMessage({
      accessToken,
      from: account.email_address,
      to,
      subject,
      bodyText: body,
    });

    await supabase
      .from("comm_email_messages")
      .update({
        status: "sent",
        gmail_message_id: sent.id,
        gmail_thread_id: sent.threadId,
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", draftInsert.data.id);

    if (delegated.active) {
      const { error: auditError } = await supabase.rpc("record_delegated_external_action", {
        _integration: "gmail",
        _action: "send_succeeded",
        _metadata: { message_record_id: draftInsert.data.id, provider_message_id: sent.id },
      });
      if (auditError) console.error("Delegated Gmail success audit failed.", auditError.code ?? "unknown");
    }

    await supabase.from("lead_followups").insert({
      lead_id: lead.id,
      author_id: actor.id,
      interaction_type: "email",
      notes: `Email sent: ${subject}\n\n${body.slice(0, 1500)}`,
      outcome: "sent",
    });

    refreshEmailPaths();
    return { ok: true, message: "Email sent via Gmail.", id: draftInsert.data.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Send failed.";
    await supabase
      .from("comm_email_messages")
      .update({
        status: "failed",
        error_message: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", draftInsert.data.id);
    return { ok: false, message };
  }
}

export async function syncInboxAction(accountId: string): Promise<EmailActionResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const id = z.string().uuid().safeParse(accountId);
  if (!id.success) return { ok: false, message: "Invalid mailbox." };

  const supabase = await createClient();
  const { data: account } = await supabase
    .from("comm_mail_accounts")
    .select("id, email_address, status, user_id")
    .eq("id", id.data)
    .eq("user_id", actor.id)
    .maybeSingle();
  if (!account) return { ok: false, message: "Mailbox not found." };
  if (account.status !== "connected") {
    return { ok: false, message: "Connect Google OAuth before syncing inbox." };
  }

  try {
    const accessToken = await getValidAccessToken(supabase, account.id, actor.id);
    const inbox = await listGmailInbox({ accessToken, maxResults: 20 });

    const { data: leads } = await supabase
      .from("leads")
      .select("id, student_email")
      .eq("assigned_to", actor.id)
      .not("student_email", "is", null);

    const emailToLead = new Map(
      ((leads ?? []) as Array<{ id: string; student_email: string | null }>)
        .filter((l) => l.student_email)
        .map((l) => [l.student_email!.trim().toLowerCase(), l.id]),
    );

    let inserted = 0;
    for (const msg of inbox) {
      const fromEmailMatch = msg.from.match(/<([^>]+)>/)?.[1] || msg.from;
      const fromEmail = fromEmailMatch.trim().toLowerCase();
      const leadId = emailToLead.get(fromEmail) ?? null;

      const existing = await supabase
        .from("comm_email_messages")
        .select("id")
        .eq("email_account_id", account.id)
        .eq("gmail_message_id", msg.id)
        .maybeSingle();
      if (existing.data?.id) continue;

      const { error } = await supabase.from("comm_email_messages").insert({
        email_account_id: account.id,
        staff_id: actor.id,
        lead_id: leadId,
        gmail_message_id: msg.id,
        gmail_thread_id: msg.threadId,
        direction: "received",
        status: "received",
        sender: msg.from,
        recipient: msg.to || account.email_address,
        subject: msg.subject,
        snippet: msg.snippet,
        body_text: msg.snippet,
        received_at: msg.date,
      });
      if (!error) inserted += 1;
    }

    const { error: accountUpdateError } = await supabase.from("comm_mail_accounts").update({
        last_synced_at: new Date().toISOString(),
        sync_status: "ok",
        updated_at: new Date().toISOString(),
      }).eq("id", account.id).eq("user_id", actor.id);
    if (!accountUpdateError) {
      await supabase.from("comm_email_sync_state").upsert({
        email_account_id: account.id,
        last_synced_at: new Date().toISOString(),
        synchronization_status: "ok",
        updated_at: new Date().toISOString(),
      });
    }

    refreshEmailPaths();
    return {
      ok: true,
      message: `Inbox synced (${inbox.length} fetched, ${inserted} stored/checked).`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Inbox sync failed.",
    };
  }
}

export async function logWhatsAppFollowupAction(input: {
  leadId: string;
  notes: string;
  outcome?: string;
  nextFollowupAt?: string;
}): Promise<EmailActionResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid(),
      notes: z.string().trim().min(1).max(5000),
      outcome: z.string().trim().max(1000).optional(),
      nextFollowupAt: z.string().trim().max(40).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid follow-up." };
  }

  const supabase = await createClient();
  let leadQuery = supabase.from("leads").select("id").eq("id", parsed.data.leadId);
  if (actor.role === "staff") leadQuery = leadQuery.eq("assigned_to", actor.id);
  const { data: lead } = await leadQuery.maybeSingle();
  if (!lead) return { ok: false, message: "Lead not found or not accessible." };

  let nextAt: string | null = null;
  if (parsed.data.nextFollowupAt) {
    const d = new Date(parsed.data.nextFollowupAt);
    if (Number.isNaN(d.getTime())) return { ok: false, message: "Invalid next follow-up date." };
    nextAt = d.toISOString();
  }

  const { error } = await supabase.from("lead_followups").insert({
    lead_id: lead.id,
    author_id: actor.id,
    interaction_type: "whatsapp",
    notes: parsed.data.notes,
    outcome: parsed.data.outcome || "whatsapp_opened",
    next_followup_at: nextAt,
  });

  if (error) return { ok: false, message: error.message };
  if ((await readDelegationStatusForRequest()).active) {
    const { error: auditError } = await supabase.rpc("record_delegated_external_action", {
      _integration: "whatsapp",
      _action: "followup_logged",
      _metadata: { lead_id: lead.id },
    });
    if (auditError) {
      return { ok: false, message: "WhatsApp activity was saved, but the impersonation audit could not be recorded." };
    }
  }
  refreshEmailPaths();
  return { ok: true, message: "WhatsApp activity logged." };
}
