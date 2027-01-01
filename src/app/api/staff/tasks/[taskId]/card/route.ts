import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { loadTaskCard } from "@/lib/tasks/card-data";

export async function GET(
  _request: Request,
  context: { params: Promise<{ taskId: string }> },
) {
  const current = await getCurrentProfile();
  if (current.status !== "authenticated") {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (!["staff", "hr_manager", "admin"].includes(current.profile.role)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { taskId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) {
    return NextResponse.json({ error: "Invalid task." }, { status: 400 });
  }

  const supabase = await createClient();
  const card = await loadTaskCard(supabase, taskId, current.profile.id);
  return NextResponse.json(card, {
    headers: { "Cache-Control": "no-store" },
  });
}
