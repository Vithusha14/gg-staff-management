import { canUseUnifiedMailbox } from "@/lib/email/unified-access";
import { listUnifiedThreads } from "@/lib/email/unified";
import { mailJson, withMailUser } from "@/lib/email/route";
import { MAIL_FOLDERS, type MailFolder } from "@/lib/email/types";
import { MailError } from "@/lib/email/errors";

export const maxDuration = 60;

export async function GET(request: Request) {
  return withMailUser(request, async (profile) => {
    if (!(await canUseUnifiedMailbox(profile))) {
      throw new MailError("Unified email is not available for this account.", 403);
    }
    const params = new URL(request.url).searchParams;
    const requested = params.get("folder") as MailFolder;
    const folder = MAIL_FOLDERS.includes(requested) ? requested : "inbox";
    const query = (params.get("q") ?? "").trim().slice(0, 300);
    const account = params.get("account");
    return mailJson(await listUnifiedThreads(profile.id, folder, query, account && account !== "all" ? account : null));
  });
}
