import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/supabase/env";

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

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("Supabase auth callback exchange failed.", error.code ?? "unknown");
    destination.searchParams.set("error", "invalid-link");
  }

  return NextResponse.redirect(destination);
}
