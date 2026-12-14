import { createClient } from "@/lib/supabase/server";
import { getGmailOAuthConfig } from "@/lib/email/config";
import type { AppRole } from "@/lib/auth/types";

export type HubChannel = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  description?: string | null;
};

export type HubMessage = {
  id: string;
  channel_id: string;
  author_id: string;
  author_name: string;
  body: string;
  message_type: string;
  created_at: string;
};

export type HubTeammate = {
  id: string;
  name: string;
  role: string;
  email?: string | null;
};

export type HubMailAccount = {
  id: string;
  email_address: string;
  provider: string;
  status: string;
  last_synced_at?: string | null;
  sync_status?: string | null;
};

export type CommLead = {
  id: string;
  student_name: string;
  student_phone: string | null;
  student_email: string | null;
  status: string;
  assigned_to: string | null;
  student_user_id: string | null;
};

export type CommEmailMessage = {
  id: string;
  lead_id: string | null;
  email_account_id: string;
  gmail_message_id: string | null;
  gmail_thread_id: string | null;
  direction: string;
  status: string;
  sender: string;
  recipient: string;
  subject: string;
  body_text: string | null;
  snippet: string | null;
  sent_at: string | null;
  received_at: string | null;
  created_at: string;
};

export type CommEmailTemplate = {
  id: string;
  template_name: string;
  subject: string;
  body: string;
};

export type CommHistoryItem = {
  id: string;
  lead_id: string;
  lead_name: string;
  interaction_type: string;
  notes: string;
  outcome: string | null;
  next_followup_at: string | null;
  created_at: string;
};

function displayName(row: Record<string, unknown>) {
  const first = String(row.first_name ?? "").trim();
  const last = String(row.last_name ?? "").trim();
  const full = `${first} ${last}`.trim();
  return full || String(row.work_email ?? row.email ?? "Teammate");
}

export async function loadCommunicationsHubData(
  currentUserId: string,
  role: AppRole,
) {
  const supabase = await createClient();
  const gmailConfigured = getGmailOAuthConfig().configured;

  const leadsQuery =
    role === "staff"
      ? supabase
          .from("leads")
          .select(
            "id, student_name, student_phone, student_email, status, assigned_to, student_user_id",
          )
          .eq("assigned_to", currentUserId)
          .order("updated_at", { ascending: false })
          .limit(100)
      : supabase
          .from("leads")
          .select(
            "id, student_name, student_phone, student_email, status, assigned_to, student_user_id",
          )
          .order("updated_at", { ascending: false })
          .limit(150);

  const [channelsRes, messagesRes, profilesRes, mailRes, leadsRes, emailMsgRes, templatesRes] =
    await Promise.all([
      supabase.from("comm_channels").select("id, slug, name, kind, description").order("name"),
      supabase
        .from("comm_messages")
        .select("id, channel_id, author_id, body, message_type, created_at")
        .order("created_at", { ascending: false })
        .limit(400),
      supabase
        .from("profiles")
        .select("id, first_name, last_name, work_email, email, role, job_title")
        .limit(200),
      supabase
        .from("comm_mail_accounts")
        .select("id, email_address, provider, status, last_synced_at, sync_status")
        .eq("user_id", currentUserId)
        .order("created_at", { ascending: false }),
      leadsQuery,
      supabase
        .from("comm_email_messages")
        .select(
          "id, lead_id, email_account_id, gmail_message_id, gmail_thread_id, direction, status, sender, recipient, subject, body_text, snippet, sent_at, received_at, created_at",
        )
        .eq("staff_id", currentUserId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("comm_email_templates")
        .select("id, template_name, subject, body")
        .eq("is_active", true)
        .order("template_name"),
    ]);

  const setupNeeded = Boolean(
    channelsRes.error?.message?.includes("relation") ||
      messagesRes.error?.message?.includes("relation") ||
      mailRes.error?.message?.includes("relation"),
  );

  const nameById = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as Record<string, unknown>[]) {
    nameById.set(String(p.id), displayName(p));
  }

  const channels: HubChannel[] = ((channelsRes.data ?? []) as Record<string, unknown>[]).map(
    (c) => ({
      id: String(c.id),
      slug: String(c.slug),
      name: String(c.name),
      kind: String(c.kind),
      description: (c.description as string | null) ?? null,
    }),
  );

  const messages: HubMessage[] = ((messagesRes.data ?? []) as Record<string, unknown>[]).map(
    (m) => ({
      id: String(m.id),
      channel_id: String(m.channel_id),
      author_id: String(m.author_id),
      author_name: nameById.get(String(m.author_id)) ?? "Teammate",
      body: String(m.body ?? ""),
      message_type: String(m.message_type ?? "text"),
      created_at: String(m.created_at),
    }),
  );

  const teammates: HubTeammate[] = ((profilesRes.data ?? []) as Record<string, unknown>[]).map(
    (p) => ({
      id: String(p.id),
      name: displayName(p),
      role: String(p.job_title ?? p.role ?? "Team"),
      email: String(p.work_email ?? p.email ?? "").trim() || null,
    }),
  );

  const mailAccounts: HubMailAccount[] = ((mailRes.data ?? []) as Record<string, unknown>[]).map(
    (m) => ({
      id: String(m.id),
      email_address: String(m.email_address),
      provider: String(m.provider),
      status: String(m.status),
      last_synced_at: (m.last_synced_at as string | null) ?? null,
      sync_status: (m.sync_status as string | null) ?? null,
    }),
  );

  const leads: CommLead[] = ((leadsRes.data ?? []) as Record<string, unknown>[]).map((l) => ({
    id: String(l.id),
    student_name: String(l.student_name ?? "Lead"),
    student_phone: (l.student_phone as string | null) ?? null,
    student_email: (l.student_email as string | null) ?? null,
    status: String(l.status ?? "new"),
    assigned_to: (l.assigned_to as string | null) ?? null,
    student_user_id: (l.student_user_id as string | null) ?? null,
  }));

  const emailMessages: CommEmailMessage[] = (
    (emailMsgRes.error ? [] : emailMsgRes.data) ?? []
  ).map((m) => {
    const row = m as Record<string, unknown>;
    return {
      id: String(row.id),
      lead_id: (row.lead_id as string | null) ?? null,
      email_account_id: String(row.email_account_id),
      gmail_message_id: (row.gmail_message_id as string | null) ?? null,
      gmail_thread_id: (row.gmail_thread_id as string | null) ?? null,
      direction: String(row.direction),
      status: String(row.status),
      sender: String(row.sender ?? ""),
      recipient: String(row.recipient ?? ""),
      subject: String(row.subject ?? ""),
      body_text: (row.body_text as string | null) ?? null,
      snippet: (row.snippet as string | null) ?? null,
      sent_at: (row.sent_at as string | null) ?? null,
      received_at: (row.received_at as string | null) ?? null,
      created_at: String(row.created_at),
    };
  });

  const templates: CommEmailTemplate[] = (
    (templatesRes.error ? [] : templatesRes.data) ?? []
  ).map((t) => {
    const row = t as Record<string, unknown>;
    return {
      id: String(row.id),
      template_name: String(row.template_name),
      subject: String(row.subject),
      body: String(row.body),
    };
  });

  const leadIds = leads.map((l) => l.id);
  let history: CommHistoryItem[] = [];
  if (leadIds.length > 0) {
    const { data: followups } = await supabase
      .from("lead_followups")
      .select("id, lead_id, interaction_type, notes, outcome, next_followup_at, created_at")
      .in("lead_id", leadIds)
      .in("interaction_type", ["whatsapp", "call", "email"])
      .order("created_at", { ascending: false })
      .limit(80);

    const leadName = new Map(leads.map((l) => [l.id, l.student_name]));
    history = ((followups ?? []) as Record<string, unknown>[]).map((f) => ({
      id: String(f.id),
      lead_id: String(f.lead_id),
      lead_name: leadName.get(String(f.lead_id)) ?? "Lead",
      interaction_type: String(f.interaction_type),
      notes: String(f.notes ?? ""),
      outcome: (f.outcome as string | null) ?? null,
      next_followup_at: (f.next_followup_at as string | null) ?? null,
      created_at: String(f.created_at),
    }));
  }

  return {
    channels,
    messages,
    teammates,
    mailAccounts,
    leads,
    emailMessages,
    templates,
    history,
    setupNeeded,
    gmailConfigured,
  };
}
