import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  exchangeEmbeddedSignupCode,
  getPhoneNumberDetails,
  listWabaPhoneNumbers,
  requestSmbSync,
  subscribeWaba,
  WhatsAppGraphError,
} from "@/lib/whatsapp/graph";
import { encryptWhatsAppToken, decryptWhatsAppToken } from "@/lib/whatsapp/token-crypto";
import { missingWhatsAppSchema } from "@/lib/whatsapp/access";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

async function audit(admin: Admin, actorId: string | null, accountId: string | null, action: string, detail: Record<string, unknown>) {
  await admin.from("comm_whatsapp_audit").insert({ actor_id: actorId, account_id: accountId, action, detail });
}

async function loadToken(admin: Admin, accountId: string) {
  const { data } = await admin
    .from("comm_whatsapp_account_secrets")
    .select("access_token_encrypted")
    .eq("account_id", accountId)
    .maybeSingle();
  const encrypted = (data as { access_token_encrypted?: string } | null)?.access_token_encrypted;
  return encrypted ? decryptWhatsAppToken(encrypted) : null;
}

export async function completeWhatsAppOnboarding(input: {
  staffId: string;
  code: string;
  wabaId: string;
  phoneNumberId?: string | null;
  businessId?: string | null;
  event: string;
}) {
  const admin = createAdminClient();
  if (!admin) throw new Error("WhatsApp inbox needs the server database key.");

  const existing = await admin.from("comm_whatsapp_accounts").select("id").eq("staff_id", input.staffId).maybeSingle();
  if (missingWhatsAppSchema(existing.error)) {
    throw new Error("Run the WhatsApp inbox SQL, then refresh.");
  }

  const exchanged = await exchangeEmbeddedSignupCode(input.code);
  if (!exchanged.access_token) throw new Error("Meta did not return an access token for this signup.");

  let phoneNumberId = input.phoneNumberId?.trim() || "";
  if (!phoneNumberId) {
    const listed = await listWabaPhoneNumbers(input.wabaId, exchanged.access_token);
    phoneNumberId = listed.data?.[0]?.id ?? "";
  }
  if (!phoneNumberId) throw new Error("Meta did not return a WhatsApp phone number ID for this signup.");

  const taken = await admin
    .from("comm_whatsapp_accounts")
    .select("id, staff_id")
    .eq("phone_number_id", phoneNumberId)
    .maybeSingle();
  if (taken.data && (taken.data as { staff_id: string }).staff_id !== input.staffId) {
    throw new Error("This WhatsApp number is already mapped to another staff account.");
  }

  const details = await getPhoneNumberDetails(phoneNumberId, exchanged.access_token).catch(() => null);
  await subscribeWaba(input.wabaId, exchanged.access_token);

  const coexistence = input.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING";
  const row = {
    staff_id: input.staffId,
    waba_id: input.wabaId,
    phone_number_id: phoneNumberId,
    display_phone_number: details?.display_phone_number ?? null,
    verified_name: details?.verified_name ?? null,
    business_id: input.businessId ?? null,
    onboarding_type: coexistence ? "coexistence" : "cloud_api",
    status: "connected",
    quality_rating: details?.quality_rating ?? null,
    last_error: null,
    connected_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const upsert = existing.data
    ? await admin.from("comm_whatsapp_accounts").update(row).eq("id", (existing.data as { id: string }).id).select("id").single()
    : await admin.from("comm_whatsapp_accounts").insert(row).select("id").single();
  if (upsert.error || !upsert.data) {
    if (missingWhatsAppSchema(upsert.error)) throw new Error("Run the WhatsApp inbox SQL, then refresh.");
    throw new Error(upsert.error?.message || "The WhatsApp number could not be saved.");
  }
  const accountId = (upsert.data as { id: string }).id;

  const secret = await admin.from("comm_whatsapp_account_secrets").upsert({
    account_id: accountId,
    access_token_encrypted: encryptWhatsAppToken(exchanged.access_token),
    updated_at: new Date().toISOString(),
  });
  if (secret.error) throw new Error("The WhatsApp token could not be stored securely.");

  await audit(admin, input.staffId, accountId, "onboard", {
    waba_id: input.wabaId,
    phone_number_id: phoneNumberId,
    event: input.event,
  });

  if (coexistence) {
    await startCoexistenceSync(accountId);
  }

  return { accountId, coexistence, displayPhone: details?.display_phone_number ?? null };
}

export async function connectWhatsAppTestNumber(staffId: string, creds: { token: string; phoneNumberId: string; wabaId: string }) {
  const admin = createAdminClient();
  if (!admin) throw new Error("WhatsApp inbox needs the server database key.");
  const details = await getPhoneNumberDetails(creds.phoneNumberId, creds.token);
  await subscribeWaba(creds.wabaId, creds.token).catch(() => undefined);

  const existing = await admin.from("comm_whatsapp_accounts").select("id, phone_number_id").eq("staff_id", staffId).maybeSingle();
  if (missingWhatsAppSchema(existing.error)) throw new Error("Run the WhatsApp inbox SQL, then refresh.");

  const taken = await admin.from("comm_whatsapp_accounts").select("staff_id").eq("phone_number_id", creds.phoneNumberId).maybeSingle();
  if (taken.data && (taken.data as { staff_id: string }).staff_id !== staffId) {
    throw new Error("This WhatsApp test number is already mapped to another staff account.");
  }

  const row = {
    staff_id: staffId,
    waba_id: creds.wabaId,
    phone_number_id: creds.phoneNumberId,
    display_phone_number: details.display_phone_number ?? null,
    verified_name: details.verified_name ?? "Meta test number",
    onboarding_type: "test",
    status: "connected",
    quality_rating: details.quality_rating ?? null,
    last_error: null,
    connected_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const upsert = existing.data
    ? await admin.from("comm_whatsapp_accounts").update(row).eq("id", (existing.data as { id: string }).id).select("id").single()
    : await admin.from("comm_whatsapp_accounts").insert(row).select("id").single();
  if (upsert.error || !upsert.data) throw new Error(upsert.error?.message || "The test number could not be saved.");
  const accountId = (upsert.data as { id: string }).id;
  await admin.from("comm_whatsapp_account_secrets").upsert({
    account_id: accountId,
    access_token_encrypted: encryptWhatsAppToken(creds.token),
    updated_at: new Date().toISOString(),
  });
  await audit(admin, staffId, accountId, "connect_test_number", { phone_number_id: creds.phoneNumberId });
  return { accountId, displayPhone: details.display_phone_number ?? null };
}

export async function startCoexistenceSync(accountId: string) {
  const admin = createAdminClient();
  if (!admin) throw new Error("WhatsApp inbox needs the server database key.");
  const accountRes = await admin
    .from("comm_whatsapp_accounts")
    .select("id, phone_number_id, onboarding_type, connected_at")
    .eq("id", accountId)
    .maybeSingle();
  const account = accountRes.data as { id: string; phone_number_id: string; onboarding_type: string; connected_at: string | null } | null;
  if (!account) throw new Error("WhatsApp number not found.");
  if (account.onboarding_type !== "coexistence") {
    throw new Error("History sync is only requested for WhatsApp Business app coexistence.");
  }
  const token = await loadToken(admin, accountId);
  if (!token) throw new Error("The stored WhatsApp token could not be read.");

  for (const syncType of ["contacts", "history"] as const) {
    const existing = await admin
      .from("comm_whatsapp_sync_jobs")
      .select("status")
      .eq("account_id", accountId)
      .eq("sync_type", syncType)
      .maybeSingle();
    const status = (existing.data as { status?: string } | null)?.status;
    if (status && status !== "pending" && status !== "failed") continue;

    await admin.from("comm_whatsapp_sync_jobs").upsert({
      account_id: accountId,
      sync_type: syncType,
      status: "pending",
      updated_at: new Date().toISOString(),
    }, { onConflict: "account_id,sync_type" });

    try {
      const requested = await requestSmbSync(
        account.phone_number_id,
        token,
        syncType === "contacts" ? "smb_app_state_sync" : "history",
      );
      await admin.from("comm_whatsapp_sync_jobs").update({
        status: "requested",
        request_id: requested.request_id ?? null,
        requested_at: new Date().toISOString(),
        last_error: null,
        updated_at: new Date().toISOString(),
      }).eq("account_id", accountId).eq("sync_type", syncType);
    } catch (cause) {
      const message = cause instanceof WhatsAppGraphError ? cause.message : "Sync request failed.";
      await admin.from("comm_whatsapp_sync_jobs").update({
        status: "failed",
        last_error: message,
        updated_at: new Date().toISOString(),
      }).eq("account_id", accountId).eq("sync_type", syncType);
      await admin.from("comm_whatsapp_accounts").update({
        last_error: message,
        updated_at: new Date().toISOString(),
      }).eq("id", accountId);
    }
  }
}
