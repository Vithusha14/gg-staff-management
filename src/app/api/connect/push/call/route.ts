import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { isUuid, pushKeys, syncCallPushes } from "@/lib/connect/push-server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const result = await getCurrentProfile();
  if (result.status !== "authenticated") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!pushKeys()) return NextResponse.json({ ok: false });
  const body = (await request.json().catch(() => null)) as { callId?: unknown } | null;
  if (!isUuid(body?.callId)) return NextResponse.json({ error: "Choose a call." }, { status: 400 });
  const supabase = await createClient();
  const { data } = await supabase
    .from("chat_call_participants")
    .select("call_id")
    .eq("call_id", body.callId)
    .eq("user_id", result.profile.id)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "You are not in this call." }, { status: 403 });
  await syncCallPushes(body.callId);
  return NextResponse.json({ ok: true });
}
