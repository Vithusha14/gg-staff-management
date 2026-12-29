import "server-only";

import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/server";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { MailError } from "@/lib/email/errors";
import { closeMailbox, isReadOnlyMailbox, openMailbox, openReadableMailbox, type Mailbox } from "@/lib/email/mailbox";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function gmailId(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new MailError("Choose an email.");
  return value;
}

export function mailJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function withMailUser(request: Request, work: (profile: AuthenticatedProfile) => Promise<Response>) {
  try {
    if (request.method !== "GET") {
      const origin = request.headers.get("origin");
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      if (origin && new URL(origin).host !== host) return mailJson({ error: "Request blocked." }, 403);
    }
    const result = await getCurrentProfile();
    if (result.status !== "authenticated") return mailJson({ error: "Sign in again." }, 401);
    const profile = result.profile;
    if (profile.role === "student" || profile.mustChangePassword) return mailJson({ error: "Email is not available for this account." }, 403);
    if (await hasDelegationContext()) return mailJson({ error: "Email is private and cannot be opened during impersonation." }, 403);
    return await work(profile);
  } catch (cause) {
    if (cause instanceof MailError) return mailJson({ error: cause.message, reconnect: cause.reconnect }, cause.status);
    console.error("Mail request failed.", cause instanceof Error ? (cause as { code?: string }).code ?? cause.name : "unknown");
    return mailJson({ error: "The mail server could not be reached. Try again." }, 502);
  }
}

type MailboxWork = (box: Mailbox, profile: AuthenticatedProfile) => Promise<Response>;

function runWithMailbox(request: Request, accountId: unknown, work: MailboxWork, allowViewing: boolean) {
  return withMailUser(request, async (profile) => {
    if (typeof accountId !== "string" || !UUID.test(accountId)) return mailJson({ error: "Choose a mailbox." }, 400);
    const box = allowViewing && request.method === "GET" ? await openReadableMailbox(accountId, profile) : await openMailbox(accountId, profile.id);
    try {
      return await work(box, profile);
    } catch (cause) {
      if (isReadOnlyMailbox(box) && cause instanceof MailError && cause.reconnect) {
        throw new MailError("This mailbox needs to be reconnected by its owner.", 409);
      }
      throw cause;
    } finally {
      await closeMailbox(box).catch(() => undefined);
    }
  });
}

/** Owner-only access to a mailbox. */
export function withMailbox(request: Request, accountId: unknown, work: MailboxWork) {
  return runWithMailbox(request, accountId, work, false);
}

/** Read access for the owner, or view-only access for an admin reading a staff company mailbox. */
export function withReadableMailbox(request: Request, accountId: unknown, work: MailboxWork) {
  return runWithMailbox(request, accountId, work, true);
}
