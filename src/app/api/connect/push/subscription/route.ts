import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { pushKeys } from "@/lib/connect/push-server";
import { hasDelegationContext } from "@/lib/supabase/impersonation";
import { createActorClient } from "@/lib/supabase/server";

async function owner() {
  const result = await getCurrentProfile();
  if (result.status !== "authenticated") return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (await hasDelegationContext()) return { error: NextResponse.json({ error: "Unavailable during impersonation." }, { status: 403 }) };
  return { profile: result.profile };
}

export async function GET() {
  const who = await owner();
  if (who.error) return who.error;
  const keys = pushKeys();
  return NextResponse.json({ publicKey: keys?.publicKey ?? null, userId: who.profile.id }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const who = await owner();
  if (who.error) return who.error;
  if (!pushKeys()) return NextResponse.json({ error: "Call alerts are not configured." }, { status: 501 });
  const body = (await request.json().catch(() => null)) as { userId?: string; endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  if (body?.userId !== who.profile.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { endpoint, keys } = body;
  if (typeof endpoint !== "string" || typeof keys?.p256dh !== "string" || typeof keys.auth !== "string") {
    return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  }
  const supabase = await createActorClient();
  const { error } = await supabase.rpc("chat_save_push_subscription", { address: endpoint, client_key: keys.p256dh, secret: keys.auth });
  if (error) return NextResponse.json({ error: "This browser could not be registered for call alerts." }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const who = await owner();
  if (who.error) return who.error;
  const body = (await request.json().catch(() => null)) as { endpoint?: string } | null;
  if (typeof body?.endpoint !== "string") return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  const supabase = await createActorClient();
  const { error } = await supabase.rpc("chat_remove_push_subscription", { address: body.endpoint });
  if (error) return NextResponse.json({ error: "Call alerts could not be turned off." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
