import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { sendTestPush } from "@/lib/connect/push-server";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

export async function POST(request: Request) {
  const result = await getCurrentProfile();
  if (result.status !== "authenticated") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (await hasDelegationContext()) return NextResponse.json({ error: "Unavailable during impersonation." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  const ok = await sendTestPush(result.profile.id, body.endpoint);
  return NextResponse.json({ ok }, { status: ok ? 200 : 502 });
}
