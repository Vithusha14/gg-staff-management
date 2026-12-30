import { loadWhatsAppThread } from "@/lib/whatsapp/inbox";
import { whatsappJson, withWhatsAppUser } from "@/lib/whatsapp/route";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  return withWhatsAppUser(request, async (profile) => {
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !UUID.test(id)) return whatsappJson({ error: "Choose a conversation." }, 400);
    return whatsappJson(await loadWhatsAppThread(profile, id));
  });
}
