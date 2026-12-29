import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/server";
import { exchangeGmailCode, MailError } from "@/lib/email/gmail";
import { encryptToken } from "@/lib/email/token-crypto";
import { emailPath } from "@/lib/positions/paths";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { hasDelegationContext, readDelegationStatusForRequest } from "@/lib/supabase/impersonation";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const base = getAppBaseUrl() || url.origin;

  if (await hasDelegationContext()) {
    if ((await readDelegationStatusForRequest()).active) {
      const supabase = await createClient();
      await supabase.rpc("record_delegated_external_action", {
        _integration: "google_oauth", _action: "callback_blocked", _metadata: {},
      });
    }
    return NextResponse.redirect(`${base}/staff/communications/email?gmail=impersonation_blocked`);
  }

  const result = await getCurrentProfile();
  if (result.status !== "authenticated") return NextResponse.redirect(`${base}/login?error=gmail_auth`);
  const profile = result.profile;
  if (profile.role === "student") return NextResponse.redirect(`${base}/`);
  const dest = `${base}${emailPath(profile)}?`;

  if (oauthError) return NextResponse.redirect(`${dest}gmail=denied`);
  if (!code || !stateRaw) return NextResponse.redirect(`${dest}gmail=missing`);

  try {
    const state = JSON.parse(Buffer.from(stateRaw, "base64url").toString("utf8")) as { uid?: string; nonce?: string; ts?: number };
    const cookieStore = await cookies();
    const expectedNonce = cookieStore.get("gg_gmail_oauth_state")?.value;
    cookieStore.delete({ name: "gg_gmail_oauth_state", path: "/api/integrations/gmail/callback" });
    if (state.uid !== profile.id || !state.nonce || !expectedNonce || state.nonce !== expectedNonce) {
      return NextResponse.redirect(`${dest}gmail=state`);
    }
    if (!state.ts || Date.now() - state.ts > 15 * 60 * 1000) return NextResponse.redirect(`${dest}gmail=expired`);

    const tokens = await exchangeGmailCode(code);
    const admin = createAdminClient();
    if (!admin) return NextResponse.redirect(`${dest}gmail=service`);
    if (!tokens.refreshToken) return NextResponse.redirect(`${dest}gmail=error`);

    const { error } = await admin.from("comm_mail_accounts").upsert(
      {
        user_id: profile.id,
        provider: "gmail",
        email_address: tokens.email,
        display_name: profile.fullName,
        status: "connected",
        access_token_encrypted: encryptToken(tokens.accessToken),
        refresh_token_encrypted: encryptToken(tokens.refreshToken),
        token_expires_at: new Date(Date.now() + tokens.expiresIn * 1000).toISOString(),
        scopes: tokens.scopes,
        sync_status: "ok",
        notes: "Connected via Google OAuth",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,email_address" },
    );
    if (error) {
      console.error("Gmail OAuth save failed.", error.code ?? "unknown");
      return NextResponse.redirect(`${dest}gmail=save`);
    }
    return NextResponse.redirect(`${dest}gmail=connected`);
  } catch (err) {
    if (err instanceof MailError) return NextResponse.redirect(`${dest}gmail=${err.message}`);
    console.error("Gmail OAuth callback failed.", err instanceof Error ? err.message : "unknown");
    return NextResponse.redirect(`${dest}gmail=error`);
  }
}
