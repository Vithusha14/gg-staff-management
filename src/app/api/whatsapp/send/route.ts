import { sendWhatsAppInboxMessage } from "@/lib/whatsapp/inbox";
import { whatsappJson, withWhatsAppUser } from "@/lib/whatsapp/route";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  return withWhatsAppUser(request, async (profile) => {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const conversationId = String(form.get("conversationId") ?? "");
      const text = String(form.get("text") ?? "");
      const file = form.get("file");
      if (!UUID.test(conversationId)) return whatsappJson({ error: "Choose a conversation." }, 400);
      let attachment: { bytes: Uint8Array; filename: string; mime: string } | null = null;
      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_BYTES) return whatsappJson({ error: "Attachments must be 8 MB or smaller." }, 400);
        attachment = {
          bytes: new Uint8Array(await file.arrayBuffer()),
          filename: file.name || "attachment",
          mime: file.type || "application/octet-stream",
        };
      }
      return whatsappJson(await sendWhatsAppInboxMessage({ profile, conversationId, text, file: attachment }));
    }

    const body = (await request.json().catch(() => null)) as { conversationId?: string; text?: string } | null;
    if (!body?.conversationId || !UUID.test(body.conversationId)) return whatsappJson({ error: "Choose a conversation." }, 400);
    return whatsappJson(await sendWhatsAppInboxMessage({ profile, conversationId: body.conversationId, text: body.text }));
  }, { write: true });
}
