import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { startCoexistenceSync } from "@/lib/whatsapp/onboarding";
import { whatsappJson, withWhatsAppUser } from "@/lib/whatsapp/route";

export async function POST(request: Request) {
  return withWhatsAppUser(request, async (profile) => {
    const parsed = z.object({ accountId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return whatsappJson({ error: "Choose a connected WhatsApp number." }, 400);
    const supabase = await createClient();
    const account = await supabase
      .from("comm_whatsapp_accounts")
      .select("id, staff_id")
      .eq("id", parsed.data.accountId)
      .maybeSingle();
    if (!account.data) return whatsappJson({ error: "WhatsApp number not found." }, 404);
    if (profile.role !== "admin" && (account.data as { staff_id: string }).staff_id !== profile.id) {
      return whatsappJson({ error: "You can only sync your own WhatsApp number." }, 403);
    }
    await startCoexistenceSync(parsed.data.accountId);
    return whatsappJson({ ok: true });
  }, { write: true });
}
