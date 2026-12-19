import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { buildIceConfig } from "@/lib/connect/ice";

export async function GET() {
  const result = await getCurrentProfile();
  if (result.status !== "authenticated" || result.profile.role === "student") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(buildIceConfig());
}
