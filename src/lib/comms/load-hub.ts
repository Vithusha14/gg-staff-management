import { createClient } from "@/lib/supabase/server";
import type { HubChannel, HubMailAccount, HubMessage, HubTeammate } from "@/components/comms/communications-hub";

function displayName(row: Record<string, unknown>) {
  const first = String(row.first_name ?? "").trim();
  const last = String(row.last_name ?? "").trim();
  const full = `${first} ${last}`.trim();
  return full || String(row.work_email ?? row.email ?? "Teammate");
}

export async function loadCommunicationsHubData(currentUserId: string) {
  const supabase = await createClient();

  const [channelsRes, messagesRes, profilesRes, mailRes] = await Promise.all([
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
      .select("id, email_address, provider, status")
      .eq("user_id", currentUserId)
      .order("created_at", { ascending: false }),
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

  const channels: HubChannel[] = ((channelsRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
    id: String(c.id),
    slug: String(c.slug),
    name: String(c.name),
    kind: String(c.kind),
    description: (c.description as string | null) ?? null,
  }));

  const messages: HubMessage[] = ((messagesRes.data ?? []) as Record<string, unknown>[]).map((m) => ({
    id: String(m.id),
    channel_id: String(m.channel_id),
    author_id: String(m.author_id),
    author_name: nameById.get(String(m.author_id)) ?? "Teammate",
    body: String(m.body ?? ""),
    message_type: String(m.message_type ?? "text"),
    created_at: String(m.created_at),
  }));

  const teammates: HubTeammate[] = ((profilesRes.data ?? []) as Record<string, unknown>[]).map((p) => ({
    id: String(p.id),
    name: displayName(p),
    role: String(p.job_title ?? p.role ?? "Team"),
    email: String(p.work_email ?? p.email ?? "").trim() || null,
  }));

  const mailAccounts: HubMailAccount[] = ((mailRes.data ?? []) as Record<string, unknown>[]).map((m) => ({
    id: String(m.id),
    email_address: String(m.email_address),
    provider: String(m.provider),
    status: String(m.status),
  }));

  return { channels, messages, teammates, mailAccounts, setupNeeded };
}
