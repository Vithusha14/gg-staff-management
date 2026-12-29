import { MailError } from "@/lib/email/errors";
import { getThread, updateThread } from "@/lib/email/mailbox";
import { gmailId, mailJson, withMailbox, withReadableMailbox } from "@/lib/email/route";
import { MAIL_ACTIONS, type MailAction } from "@/lib/email/types";

export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return withReadableMailbox(request, params.get("account"), async (box) => mailJson(await getThread(box, gmailId(params.get("id")))));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { account?: unknown; id?: unknown; action?: MailAction } | null;
  return withMailbox(request, body?.account, async (box) => {
    const action = body?.action;
    if (!action || !MAIL_ACTIONS.includes(action)) throw new MailError("Unknown email action.");
    await updateThread(box, gmailId(body?.id), action);
    return mailJson({ ok: true });
  });
}
