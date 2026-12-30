import { loadWhatsAppInbox } from "@/lib/whatsapp/inbox";
import { whatsappJson, withWhatsAppUser } from "@/lib/whatsapp/route";

export async function GET(request: Request) {
  return withWhatsAppUser(request, async (profile) => {
    const params = new URL(request.url).searchParams;
    const staffId = profile.role === "admin" ? params.get("staff") : null;
    const data = await loadWhatsAppInbox(profile, { staffId, q: params.get("q") });
    return whatsappJson({ ...data, role: profile.role, currentUserId: profile.id });
  });
}
