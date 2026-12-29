import { getAttachment, getRawMessage } from "@/lib/email/mailbox";
import { encodeFilename } from "@/lib/email/mime";
import { gmailId, withReadableMailbox } from "@/lib/email/route";

export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return withReadableMailbox(request, params.get("account"), async (box) => {
    const message = await getRawMessage(box, gmailId(params.get("message")));
    const file = await getAttachment(box, message, params.get("part") ?? "");
    const ascii = file.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
    // Streamed so larger files are not held to the buffered response limit.
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(file.data));
        controller.close();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeFilename(file.filename)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  });
}
