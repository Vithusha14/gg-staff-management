import { getAppBaseUrl } from "@/lib/supabase/env";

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
    configured: Boolean(clientId && clientSecret && getTokenEncryptionKey()),
  };
}

/** Optional allowlist for Gmail connections. When empty, any verified Google account is accepted. */
export function getAllowedEmailDomains(): string[] {
  const raw = process.env.COMPANY_EMAIL_DOMAINS?.trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

export function isAllowedGmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf("@");
  if (at < 1) return false;
  const allowed = getAllowedEmailDomains();
  return !allowed.length || allowed.includes(normalized.slice(at + 1));
}

/** gmail.modify covers reading, sending, drafts and labelling. */
export const GMAIL_OAUTH_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.modify",
].join(" ");

function port(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : fallback;
}

/** Roles whose connected company mailboxes admins may view. */
export const ADMIN_VIEWABLE_MAIL_ROLES = ["staff", "hr_manager"];

export function isCompanyMailbox(provider: unknown, email: unknown, domains: string[]) {
  return provider === "imap" && typeof email === "string" && domains.includes(email.trim().toLowerCase().split("@")[1] ?? "");
}

/** Company mailbox server. The host is fixed here so users cannot point the portal at another server. */
export function getCompanyMailConfig() {
  const domains = (process.env.IMAP_EMAIL_DOMAINS?.trim() || "global-guidance.com")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d));
  const imapHost = process.env.MAIL_IMAP_HOST?.trim() || (domains[0] ? `mail.${domains[0]}` : "");
  const imapPort = port(process.env.MAIL_IMAP_PORT, 993);
  const smtpHost = process.env.MAIL_SMTP_HOST?.trim() || imapHost;
  const smtpPort = port(process.env.MAIL_SMTP_PORT, 465);
  const webmail = process.env.MAIL_WEBMAIL_URL?.trim() || (imapHost ? `https://${imapHost}:2096` : "");
  return {
    domains,
    imapHost,
    imapPort,
    smtpHost,
    smtpPort,
    webmail: webmail.startsWith("https://") ? webmail : null,
    configured: Boolean(domains.length && imapHost && getTokenEncryptionKey() && process.env.SUPABASE_SERVICE_ROLE_KEY),
  };
}

export function getTokenEncryptionKey(): string | null {
  return process.env.EMAIL_TOKEN_ENCRYPTION_KEY?.trim() || null;
}
