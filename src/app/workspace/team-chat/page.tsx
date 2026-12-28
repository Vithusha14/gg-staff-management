import type { Metadata } from "next";
import { GgConnect } from "@/components/connect/gg-connect";
import { requireConnect } from "@/lib/connect/access";
import { parseBootstrap, studentChannelRpc } from "@/lib/connect/types";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "GG Connect | Global Guidance" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function needsSetup(message: string) {
  return /schema cache|could not find|does not exist|chat_bootstrap|PGRST202|42883/i.test(message);
}

function uuidParam(value: string | string[] | undefined) {
  return typeof value === "string" && UUID.test(value) ? value : null;
}

export default async function TeamChatPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireConnect();
  const params = await searchParams;
  const supabase = await createClient();
  const first = await supabase.rpc("chat_bootstrap");
  const message = first.error?.message ?? "";
  const setupNeeded = Boolean(first.error && needsSetup(message));
  let boot = first.data && !first.error ? parseBootstrap(first.data) : null;
  let initialChannelId = uuidParam(params.channel);
  let linkError: string | null = null;

  if (boot) {
    const isStudent = profile.role === "student";
    const leadId = isStudent ? boot.students[0]?.leadId ?? null : uuidParam(params.lead);
    const linked = boot.channels.find((channel) => channel.id === initialChannelId);
    if (leadId && !(isStudent && linked)) {
      const student = boot.students.find((item) => item.leadId === leadId);
      const desk = isStudent ? "counsellor" : student?.desk ?? "counsellor";
      const known = boot.channels.find((channel) => channel.kind === "student" && channel.leadId === leadId && (channel.desk ?? "counsellor") === desk);
      if (known) {
        initialChannelId = known.id;
      } else {
        const rpc = studentChannelRpc(leadId, student?.desk);
        const opened = await supabase.rpc(rpc.name, rpc.args);
        if (opened.error || !opened.data) {
          linkError = opened.error?.message ?? "That student conversation could not be opened.";
        } else {
          initialChannelId = String(opened.data);
          const reloaded = await supabase.rpc("chat_bootstrap");
          if (reloaded.data && !reloaded.error) boot = parseBootstrap(reloaded.data);
        }
      }
    }
    if (initialChannelId && !boot.channels.some((channel) => channel.id === initialChannelId)) {
      initialChannelId = null;
      linkError = "That conversation is no longer available.";
    }
  }

  return (
    <GgConnect
      key={initialChannelId ?? "default"}
      me={{ id: profile.id, name: profile.fullName, role: profile.role }}
      isAdmin={profile.role === "admin"}
      setupNeeded={setupNeeded}
      loadError={first.error && !setupNeeded ? message : linkError}
      initial={boot}
      initialChannelId={initialChannelId}
    />
  );
}
