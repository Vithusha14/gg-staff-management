import { NextResponse } from "next/server";
import { pushCallState, readCallToken, syncCallPushes } from "@/lib/connect/push-server";

/** Used by the background call alert, which may run after the browser window is closed. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; decline?: unknown } | null;
  const target = readCallToken(body?.token);
  if (!target) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const state = await pushCallState(target.callId, target.userId, body?.decline === true);
  if (!state) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  if (state === "missed") await syncCallPushes(target.callId);
  return NextResponse.json({ state }, { headers: { "Cache-Control": "no-store" } });
}
