import { listThreads } from "@/lib/email/mailbox";
import { mailJson, withReadableMailbox } from "@/lib/email/route";
import { MAIL_FOLDERS, type MailFolder } from "@/lib/email/types";

export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return withReadableMailbox(request, params.get("account"), async (box) => {
    const requested = params.get("folder") as MailFolder;
    const folder = MAIL_FOLDERS.includes(requested) ? requested : "inbox";
    const query = (params.get("q") ?? "").trim().slice(0, 300);
    const page = params.get("page")?.slice(0, 200) || undefined;
    return mailJson(await listThreads(box, folder, query, page));
  });
}
