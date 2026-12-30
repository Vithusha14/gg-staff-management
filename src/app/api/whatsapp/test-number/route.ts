import { getWhatsAppCloudConfig } from "@/lib/whatsapp/config";
import { connectWhatsAppTestNumber } from "@/lib/whatsapp/onboarding";
import { whatsappJson, withWhatsAppUser } from "@/lib/whatsapp/route";

export async function POST(request: Request) {
  return withWhatsAppUser(request, async (profile) => {
    const test = getWhatsAppCloudConfig().testNumber;
    if (!test.ready) return whatsappJson({ error: "Meta test number credentials are not configured." }, 503);
    const result = await connectWhatsAppTestNumber(profile.id, {
      token: test.token,
      phoneNumberId: test.phoneNumberId,
      wabaId: test.wabaId,
    });
    return whatsappJson({ ok: true, ...result });
  }, { write: true });
}
