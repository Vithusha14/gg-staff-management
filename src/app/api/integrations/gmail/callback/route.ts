import { NextResponse } from "next/server";
import { exchangeGmailCode } from "@/lib/email/gmail";
import { GMAIL_OAUTH_SCOPES } from "@/lib/email/config";
import { encryptToken } from "@/lib/email/token-crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/supabase/env";

function portalPath(role: string) {
  if (role === "admin") return "/admin/communications";
  if (role === "hr_manager") return "/hr/communications";
  return "/staff/communications";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const base = getAppBaseUrl() || url.origin;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${base}/login?error=gmail_auth`);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  const role = String(profile?.role ?? "staff");
  const dest = `${base}${portalPath(role)}?tab=email`;

  if (oauthError) {
    return NextResponse.redirect(`${dest}&gmail=denied`);
  }
  if (!code || !stateRaw) {
    return NextResponse.redirect(`${dest}&gmail=missing`);
  }

  try {
    const state = JSON.parse(Buffer.from(stateRaw, "base64url").toString("utf8")) as {
      uid?: string;
      ts?: number;
    };
    if (state.uid !== user.id) {
      return NextResponse.redirect(`${dest}&gmail=state`);
    }
    if (state.ts && Date.now() - state.ts > 15 * 60 * 1000) {
      return NextResponse.redirect(`${dest}&gmail=expired`);
    }

    const tokens = await exchangeGmailCode(code);
    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.redirect(`${dest}&gmail=service`);
    }

    const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000).toISOString();
    const { error } = await admin.from("comm_mail_accounts").upsert(
      {
        user_id: user.id,
        provider: "gmail",
        email_address: tokens.email,
        status: "connected",
        access_token_encrypted: encryptToken(tokens.accessToken),
        refresh_token_encrypted: tokens.refreshToken
          ? encryptToken(tokens.refreshToken)
          : null,
        token_expires_at: expiresAt,
        scopes: GMAIL_OAUTH_SCOPES,
        sync_status: "ok",
        notes: "Connected via Google OAuth",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,email_address" },
    );

    if (error) {
      console.error("Gmail OAuth save failed.", error.message);
      return NextResponse.redirect(`${dest}&gmail=save`);
    }

    return NextResponse.redirect(`${dest}&gmail=connected`);
  } catch (err) {
    console.error("Gmail OAuth callback failed.", err);
    return NextResponse.redirect(`${dest}&gmail=error`);
  }
}
