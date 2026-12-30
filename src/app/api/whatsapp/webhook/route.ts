import { getWhatsAppCloudConfig } from "@/lib/whatsapp/config";
import { processWhatsAppWebhook, verifyWhatsAppSignature } from "@/lib/whatsapp/webhook";

export const maxDuration = 60;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = getWhatsAppCloudConfig().verifyToken;
  if (mode === "subscribe" && expected && token === expected && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyWhatsAppSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }
  try {
    await processWhatsAppWebhook(raw);
    return new Response("EVENT_RECEIVED", { status: 200 });
  } catch {
    return new Response("Webhook processing failed", { status: 500 });
  }
}
