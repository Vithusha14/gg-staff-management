import type { Metadata } from "next";
import { GgConnect } from "@/components/connect/gg-connect";
import { requireConnect } from "@/lib/connect/access";
import { parseBootstrap } from "@/lib/connect/types";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "GG Connect | Global Guidance" };

function needsSetup(message: string) {
  return /schema cache|could not find|does not exist|chat_bootstrap|PGRST202|42883/i.test(message);
}

export default async function TeamChatPage() {
  const profile = await requireConnect();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("chat_bootstrap");
  const message = error?.message ?? "";
  const setupNeeded = Boolean(error && needsSetup(message));

  return (
    <GgConnect
      me={{ id: profile.id, name: profile.fullName, role: profile.role }}
      isAdmin={profile.role === "admin"}
      setupNeeded={setupNeeded}
      loadError={error && !setupNeeded ? message : null}
      initial={data && !error ? parseBootstrap(data) : null}
    />
  );
}
