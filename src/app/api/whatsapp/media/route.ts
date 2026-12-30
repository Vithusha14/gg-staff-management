import { loadWhatsAppMedia } from "@/lib/whatsapp/inbox";
import { withWhatsAppUser } from "@/lib/whatsapp/route";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  return withWhatsAppUser(request, async (profile) => {
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !UUID.test(id)) return new Response("Choose a file.", { status: 400 });
    const file = await loadWhatsAppMedia(profile, id);
    return new Response(file.bytes, {
      headers: {
        "Content-Type": file.mime,
        "Content-Disposition": `inline; filename="${file.filename.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
