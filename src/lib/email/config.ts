import { getAppBaseUrl } from "@/lib/supabase/env";

const DEFAULT_ALLOWED_DOMAINS = ["global-guidance.com", "global-guidance.lk"];

export function getGmailOAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const configuredRedirect = process.env.GOOGLE_REDIRECT_URI?.trim() || "";
  const base = getAppBaseUrl() || "http://localhost:3000";
  const redirectUri =
    configuredRedirect || `${base.replace(/\/$/, "")}/api/integrations/gmail/callback`;

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

export function getAllowedEmailDomains(): string[] {
  const raw = process.env.COMPANY_EMAIL_DOMAINS?.trim();
  if (!raw) return DEFAULT_ALLOWED_DOMAINS;
  return raw
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

export function isCompanyEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf("@");
  if (at < 1) return false;
  const domain = normalized.slice(at + 1);
  return getAllowedEmailDomains().includes(domain);
}

/** Gmail API scopes — restricted; Google verification required for production. */
export const GMAIL_OAUTH_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.modify",
].join(" ");

export function getTokenEncryptionKey(): string | null {
  return process.env.EMAIL_TOKEN_ENCRYPTION_KEY?.trim() || null;
}
