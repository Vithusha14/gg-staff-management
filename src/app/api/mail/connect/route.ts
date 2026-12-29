import { z } from "zod";
import { MailError } from "@/lib/email/errors";
import { connectCompanyMailbox } from "@/lib/email/mailbox";
import { mailJson, withMailUser } from "@/lib/email/route";

const input = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(256),
});

export const maxDuration = 60;

export async function POST(request: Request) {
  return withMailUser(request, async (profile) => {
    if (!request.headers.get("origin")) throw new MailError("Request blocked.", 403);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new MailError("Enter your email and password.");
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new MailError("Enter your company email address and password.");
    const account = await connectCompanyMailbox(profile.id, profile.fullName, parsed.data.email, parsed.data.password);
    return mailJson({ ok: true, account });
  });
}
