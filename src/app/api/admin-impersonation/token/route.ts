import { NextResponse } from "next/server";
import { getDelegatedAccessToken, hasDelegationCookie, readDelegationStatusForRequest } from "@/lib/supabase/impersonation";

export async function GET() {
  const status = await readDelegationStatusForRequest();
  if (!status.active) {
    const required = await hasDelegationCookie();
    return NextResponse.json({ active: false, required, token: null }, {
      status: required ? 401 : 200,
      headers: { "Cache-Control": "no-store, private" },
    });
  }
  const token = await getDelegatedAccessToken();
  if (!token) {
    return NextResponse.json({ active: false, required: true, token: null }, {
      status: 401,
      headers: { "Cache-Control": "no-store, private" },
    });
  }
  return NextResponse.json(
    { active: true, token, subjectName: status.subjectName, expiresAt: status.expiresAt },
    { headers: { "Cache-Control": "no-store, private" } },
  );
}
