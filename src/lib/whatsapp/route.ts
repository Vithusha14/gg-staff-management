import "server-only";

import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { WhatsAppAccessError } from "@/lib/whatsapp/access";
import { WhatsAppGraphError } from "@/lib/whatsapp/graph";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

export function whatsappJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function withWhatsAppUser(
  request: Request,
  work: (profile: AuthenticatedProfile) => Promise<Response>,
  options: { write?: boolean } = {},
) {
  try {
    if (request.method !== "GET") {
      const origin = request.headers.get("origin");
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      if (origin && new URL(origin).host !== host) return whatsappJson({ error: "Request blocked." }, 403);
    }
    const result = await getCurrentProfile();
    if (result.status !== "authenticated") return whatsappJson({ error: "Sign in again." }, 401);
    const profile = result.profile;
    if (profile.role === "student" || profile.mustChangePassword) {
      return whatsappJson({ error: "WhatsApp inbox is not available for this account." }, 403);
    }
    if (options.write && (await hasDelegationContext())) {
      return whatsappJson({ error: "WhatsApp inbox actions are unavailable during impersonation." }, 403);
    }
    return await work(profile);
  } catch (cause) {
    if (cause instanceof WhatsAppAccessError) return whatsappJson({ error: cause.message }, cause.status);
    if (cause instanceof WhatsAppGraphError) {
      return whatsappJson({ error: cause.message, billingRequired: cause.billingRequired }, cause.billingRequired ? 402 : 502);
    }
    const message = cause instanceof Error ? cause.message : "WhatsApp request failed.";
    if (message.includes("Run the WhatsApp inbox SQL")) return whatsappJson({ error: message }, 503);
    return whatsappJson({ error: message }, 500);
  }
}
