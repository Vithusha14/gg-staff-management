import { NextResponse, type NextRequest } from "next/server";
import { createActorClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

export async function GET(request: NextRequest) {
  const appBaseUrl = getAppBaseUrl();

  if (!appBaseUrl) {
    return NextResponse.json(
      { error: "Application URL is not configured." },
      { status: 500 },
    );
  }

  const destination = new URL("/reset-password", appBaseUrl);
  const code = request.nextUrl.searchParams.get("code");
  const authError = request.nextUrl.searchParams.get("error");

  if (!code || authError) {
    destination.searchParams.set("error", "invalid-link");
    return NextResponse.redirect(destination);
  }

  if (await hasDelegationContext()) {
    destination.searchParams.set("error", "impersonation");
    return NextResponse.redirect(destination);
  }

  const supabase = await createActorClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("Supabase auth callback exchange failed.", error.code ?? "unknown");
    destination.searchParams.set("error", "invalid-link");
  }

  return NextResponse.redirect(destination);
}
