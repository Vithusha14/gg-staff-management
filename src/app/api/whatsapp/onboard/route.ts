import { z } from "zod";
import { completeWhatsAppOnboarding } from "@/lib/whatsapp/onboarding";
import { whatsappJson, withWhatsAppUser } from "@/lib/whatsapp/route";
import { getWhatsAppCloudConfig } from "@/lib/whatsapp/config";

const bodySchema = z.object({
  code: z.string().min(8),
  wabaId: z.string().min(3),
  phoneNumberId: z.string().optional().nullable(),
  businessId: z.string().optional().nullable(),
  event: z.string().min(3),
});

export async function POST(request: Request) {
  return withWhatsAppUser(request, async (profile) => {
    if (!getWhatsAppCloudConfig().signupReady) {
      return whatsappJson({ error: "Meta Embedded Signup is not configured yet." }, 503);
    }
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return whatsappJson({ error: "Meta signup did not return the required details." }, 400);
    if (!["FINISH", "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"].includes(parsed.data.event)) {
      return whatsappJson({ error: "WhatsApp signup was not completed." }, 400);
    }
    const result = await completeWhatsAppOnboarding({
      staffId: profile.id,
      code: parsed.data.code,
      wabaId: parsed.data.wabaId,
      phoneNumberId: parsed.data.phoneNumberId,
      businessId: parsed.data.businessId,
      event: parsed.data.event,
    });
    return whatsappJson({ ok: true, ...result });
  }, { write: true });
}
