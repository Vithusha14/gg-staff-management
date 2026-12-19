import "server-only";

import { createPrivateKey, sign } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { createActorClient } from "./server";

export const IMPERSONATION_COOKIE = "gg_admin_delegation";
export const DELEGATION_MAX_AGE_SECONDS = 30 * 60;
const ACCESS_TOKEN_SECONDS = 60;

export type DelegationStatus = {
  active: boolean;
  actorId?: string;
  sessionId?: string;
  subjectId?: string;
  subjectName?: string;
  expiresAt?: string;
};

function config() {
  const keyValue = process.env.SUPABASE_IMPERSONATION_JWT_PRIVATE_KEY;
  const kid = process.env.SUPABASE_IMPERSONATION_JWT_KEY_ID;
  if (!keyValue || !kid) throw new Error("Delegated access is not configured.");
  const normalized = keyValue.replace(/\\n/g, "\n").trim();
  const key = normalized.startsWith("{")
    ? createPrivateKey({ key: JSON.parse(normalized), format: "jwk" })
    : createPrivateKey(normalized);
  return { key, kid };
}

export function isDelegationSigningConfigured() {
  try {
    const { key, kid } = config();
    return Boolean(kid.trim()) && key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1";
  } catch {
    return false;
  }
}

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function getSessionId(accessToken: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { session_id?: unknown };
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch {
    return null;
  }
}

async function loadDelegationStatus(): Promise<DelegationStatus> {
  const cookieStore = await cookies();
  const id = cookieStore.get(IMPERSONATION_COOKIE)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return { active: false };

  const supabase = await createActorClient();
  const [{ data: { user }, error: userError }, { data: { session }, error: sessionError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getSession(),
  ]);
  if (userError || sessionError || !user || !session) return { active: false };
  const actorSessionId = getSessionId(session.access_token);
  if (!actorSessionId) return { active: false };

  const { data, error } = await supabase.rpc("get_admin_impersonation_session", { _id: id });
  if (error || !data?.length) return { active: false };
  const record = data[0] as { session_id: string; subject_id: string; subject_name: string; expires_at: string };
  return {
    active: true,
    actorId: user.id,
    sessionId: record.session_id,
    subjectId: record.subject_id,
    subjectName: record.subject_name,
    expiresAt: record.expires_at,
  };
}

export const getDelegationStatus = cache(loadDelegationStatus);

export async function hasDelegationCookie() {
  const cookieStore = await cookies();
  return Boolean(cookieStore.get(IMPERSONATION_COOKIE)?.value);
}

export async function hasDelegationContext() {
  return (await hasDelegationCookie()) || (await getDelegationStatus()).active;
}

async function getDelegatedAccessTokenUncached(): Promise<string | null> {
  const status = await getDelegationStatus();
  if (!status.active || !status.sessionId || !status.subjectId) return null;

  const supabase = await createActorClient();
  const [{ data: { user }, error: userError }, { data: { session }, error: sessionError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getSession(),
  ]);
  if (userError || sessionError || !user || !session) return null;
  const actorSessionId = getSessionId(session.access_token);
  if (!actorSessionId) return null;

  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "ES256", typ: "JWT", kid: config().kid });
  const payload = encode({
    iss: "supabase",
    aud: "authenticated",
    role: "authenticated",
    sub: status.subjectId,
    actor_id: user.id,
    delegation_id: status.sessionId,
    session_id: actorSessionId,
    iat: now,
    exp: now + ACCESS_TOKEN_SECONDS,
  });
  const input = `${header}.${payload}`;
  const signature = sign("sha256", Buffer.from(input), {
    key: config().key,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return `${input}.${signature}`;
}

export const getDelegatedAccessToken = cache(getDelegatedAccessTokenUncached);

export async function readDelegationStatusForRequest() {
  return getDelegationStatus();
}
