import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { loadIceConfig } from "@/lib/connect/ice";
import { getLinkedStudentLead } from "@/lib/student/server";

export async function GET() {
  const result = await getCurrentProfile();
  if (result.status !== "authenticated") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (result.profile.role === "student" && !(await getLinkedStudentLead(result.profile.id))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await loadIceConfig(), { headers: { "Cache-Control": "private, no-store" } });
}
