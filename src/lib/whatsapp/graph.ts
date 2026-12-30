import "server-only";

import { getWhatsAppCloudConfig } from "@/lib/whatsapp/config";

export class WhatsAppGraphError extends Error {
  code: string | null;
  status: number;
  billingRequired: boolean;

  constructor(message: string, options: { code?: string | null; status?: number; billingRequired?: boolean } = {}) {
    super(message);
    this.name = "WhatsAppGraphError";
    this.code = options.code ?? null;
    this.status = options.status ?? 502;
    this.billingRequired = Boolean(options.billingRequired);
  }
}

type GraphErrorBody = {
  error?: {
    message?: string;
    code?: number;
    error_subcode?: number;
    error_user_msg?: string;
    error_data?: { details?: string };
  };
};

function graphUrl(path: string) {
  const { graphVersion } = getWhatsAppCloudConfig();
  const trimmed = path.startsWith("/") ? path : `/${path}`;
  return `https://graph.facebook.com/${graphVersion}${trimmed}`;
}

function billingRequiredFrom(body: GraphErrorBody | null, status: number) {
  const code = body?.error?.code;
  const message = `${body?.error?.message ?? ""} ${body?.error?.error_user_msg ?? ""} ${body?.error?.error_data?.details ?? ""}`.toLowerCase();
  return (
    status === 402 ||
    code === 131042 ||
    code === 131047 ||
    message.includes("payment") ||
    message.includes("billing") ||
    message.includes("credit line")
  );
}

export async function graphJson<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown; query?: Record<string, string> } = {},
): Promise<T> {
  const url = new URL(graphUrl(path));
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const body = (parsed ?? {}) as GraphErrorBody;
    const message =
      body.error?.error_user_msg ||
      body.error?.message ||
      `WhatsApp API request failed (${response.status}).`;
    throw new WhatsAppGraphError(message, {
      code: body.error?.code != null ? String(body.error.code) : null,
      status: response.status,
      billingRequired: billingRequiredFrom(body, response.status),
    });
  }
  return parsed as T;
}

export async function exchangeEmbeddedSignupCode(code: string) {
  const { appId, appSecret } = getWhatsAppCloudConfig();
  if (!appId || !appSecret) throw new WhatsAppGraphError("Meta app credentials are not configured.", { status: 503 });
  return graphJson<{ access_token?: string; token_type?: string }>("/oauth/access_token", {
    query: { client_id: appId, client_secret: appSecret, code },
  });
}

export async function subscribeWaba(wabaId: string, token: string) {
  return graphJson<{ success?: boolean }>(`/${wabaId}/subscribed_apps`, { method: "POST", token });
}

export async function getPhoneNumberDetails(phoneNumberId: string, token: string) {
  return graphJson<{
    id?: string;
    display_phone_number?: string;
    verified_name?: string;
    quality_rating?: string;
    status?: string;
  }>(`/${phoneNumberId}`, {
    token,
    query: { fields: "id,display_phone_number,verified_name,quality_rating,status" },
  });
}

export async function listWabaPhoneNumbers(wabaId: string, token: string) {
  return graphJson<{ data?: Array<{ id: string; display_phone_number?: string; verified_name?: string }> }>(
    `/${wabaId}/phone_numbers`,
    { token, query: { fields: "id,display_phone_number,verified_name" } },
  );
}

export async function requestSmbSync(phoneNumberId: string, token: string, syncType: "smb_app_state_sync" | "history") {
  return graphJson<{ messaging_product?: string; request_id?: string }>(`/${phoneNumberId}/smb_app_data`, {
    method: "POST",
    token,
    body: { messaging_product: "whatsapp", sync_type: syncType },
  });
}

export async function sendWhatsAppText(phoneNumberId: string, token: string, to: string, body: string) {
  return graphJson<{ messages?: Array<{ id?: string }> }>(`/${phoneNumberId}/messages`, {
    method: "POST",
    token,
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { preview_url: false, body },
    },
  });
}

export async function uploadWhatsAppMedia(phoneNumberId: string, token: string, file: Blob, filename: string, mime: string) {
  const { graphVersion } = getWhatsAppCloudConfig();
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", mime);
  form.set("file", file, filename);
  const response = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
    cache: "no-store",
  });
  const parsed = (await response.json().catch(() => null)) as { id?: string; error?: { message?: string; code?: number } } | null;
  if (!response.ok || !parsed?.id) {
    throw new WhatsAppGraphError(parsed?.error?.message || "The attachment could not be uploaded to WhatsApp.", {
      code: parsed?.error?.code != null ? String(parsed.error.code) : null,
      status: response.status,
      billingRequired: parsed?.error?.code === 131042,
    });
  }
  return parsed.id;
}

export async function sendWhatsAppMedia(
  phoneNumberId: string,
  token: string,
  to: string,
  type: "image" | "video" | "audio" | "document",
  mediaId: string,
  caption?: string,
  filename?: string,
) {
  const media: Record<string, string> = { id: mediaId };
  if (caption && type !== "audio") media.caption = caption;
  if (filename && type === "document") media.filename = filename;
  return graphJson<{ messages?: Array<{ id?: string }> }>(`/${phoneNumberId}/messages`, {
    method: "POST",
    token,
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type,
      [type]: media,
    },
  });
}

export async function getMediaUrl(mediaId: string, token: string) {
  return graphJson<{ url?: string; mime_type?: string; sha256?: string; file_size?: number }>(`/${mediaId}`, { token });
}

export async function downloadMediaBytes(url: string, token: string) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new WhatsAppGraphError("WhatsApp media could not be downloaded.", { status: response.status });
  }
  const mime = response.headers.get("content-type") || "application/octet-stream";
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { bytes, mime };
}
