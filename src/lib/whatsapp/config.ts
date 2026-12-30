import "server-only";

import { getAppBaseUrl } from "@/lib/supabase/env";
import { getTokenEncryptionKey } from "@/lib/email/config";

export function getWhatsAppEncryptionKey(): string | null {
  return process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY?.trim() || getTokenEncryptionKey();
}

export function getWhatsAppCloudConfig() {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID?.trim() || process.env.META_APP_ID?.trim() || "";
  const appSecret = process.env.META_APP_SECRET?.trim() || "";
  const configId = process.env.NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID?.trim() || process.env.META_WHATSAPP_CONFIG_ID?.trim() || "";
  const verifyToken = process.env.META_WHATSAPP_VERIFY_TOKEN?.trim() || "";
  const graphVersion = process.env.META_GRAPH_API_VERSION?.trim() || "v23.0";
  const base = getAppBaseUrl() || "";
  const webhookUrl = base ? `${base.replace(/\/$/, "")}/api/whatsapp/webhook` : "";

  return {
    appId,
    appSecret,
    configId,
    verifyToken,
    graphVersion: graphVersion.startsWith("v") ? graphVersion : `v${graphVersion}`,
    webhookUrl,
    encryptionReady: Boolean(getWhatsAppEncryptionKey()),
    signupReady: Boolean(appId && appSecret && configId && getWhatsAppEncryptionKey() && process.env.SUPABASE_SERVICE_ROLE_KEY),
    webhookReady: Boolean(appSecret && verifyToken && process.env.SUPABASE_SERVICE_ROLE_KEY),
    testNumber: {
      token: process.env.META_WHATSAPP_TEST_TOKEN?.trim() || "",
      phoneNumberId: process.env.META_WHATSAPP_TEST_PHONE_NUMBER_ID?.trim() || "",
      wabaId: process.env.META_WHATSAPP_TEST_WABA_ID?.trim() || "",
      get ready() {
        return Boolean(this.token && this.phoneNumberId && this.wabaId && getWhatsAppEncryptionKey() && process.env.SUPABASE_SERVICE_ROLE_KEY);
      },
    },
  };
}

export function whatsappSetupGaps() {
  const config = getWhatsAppCloudConfig();
  const gaps: string[] = [];
  if (!config.appId) gaps.push("META_APP_ID / NEXT_PUBLIC_META_APP_ID");
  if (!config.appSecret) gaps.push("META_APP_SECRET");
  if (!config.configId) gaps.push("META_WHATSAPP_CONFIG_ID / NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID");
  if (!config.verifyToken) gaps.push("META_WHATSAPP_VERIFY_TOKEN");
  if (!config.encryptionReady) gaps.push("WHATSAPP_TOKEN_ENCRYPTION_KEY or EMAIL_TOKEN_ENCRYPTION_KEY");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) gaps.push("SUPABASE_SERVICE_ROLE_KEY");
  return gaps;
}
