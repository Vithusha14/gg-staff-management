"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { getGmailOAuthConfig } from "@/lib/email/config";
import { buildGmailAuthUrl } from "@/lib/email/gmail";
import { revokeMailbox } from "@/lib/email/mailbox";
import { createClient } from "@/lib/supabase/server";
import { hasDelegationContext, readDelegationStatusForRequest } from "@/lib/supabase/impersonation";

export type EmailActionResult =
  | { ok: true; message: string; id?: string; authUrl?: string }
  | { ok: false; message: string };

function refreshEmailPaths() {
  revalidatePath("/staff/communications", "layout");
  revalidatePath("/admin/communications", "layout");
  revalidatePath("/hr/communications", "layout");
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
        "Gmail is not set up yet. Ask an admin to finish the Google setup.",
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

  if (await hasDelegationContext()) return { ok: false, message: "Email is unavailable during impersonation." };
  try {
    await revokeMailbox(id.data, actor.id);
  } catch (cause) {
    return { ok: false, message: cause instanceof Error ? cause.message : "The mailbox could not be disconnected." };
  }
  refreshEmailPaths();
  return { ok: true, message: "Mailbox disconnected." };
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
