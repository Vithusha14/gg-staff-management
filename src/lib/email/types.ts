export const MAIL_FOLDERS = ["inbox", "starred", "sent", "drafts", "all", "spam", "trash"] as const;
export type MailFolder = (typeof MAIL_FOLDERS)[number];

export const MAIL_ACTIONS = ["read", "unread", "star", "unstar", "archive", "inbox", "trash", "restore", "spam"] as const;
export type MailAction = (typeof MAIL_ACTIONS)[number];

/** Vercel limits request bodies to 4.5 MB. */
export const MAIL_UPLOAD_LIMIT = 3 * 1024 * 1024;

export type MailThreadSummary = {
  id: string;
  subject: string;
  from: string;
  to: string;
  snippet: string;
  date: string | null;
  count: number;
  unread: boolean;
  starred: boolean;
  hasAttachment: boolean;
};

export type MailAttachment = {
  partId: string;
  filename: string;
  mimeType: string;
  size: number;
};

export type MailMessage = {
  id: string;
  threadId: string;
  from: string;
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
  subject: string;
  date: string | null;
  snippet: string;
  text: string;
  html: string;
  unread: boolean;
  starred: boolean;
  draft: boolean;
  sent: boolean;
  attachments: MailAttachment[];
};

export type MailThread = { id: string; subject: string; messages: MailMessage[] };

export type MailSetup = {
  companyConfigured: boolean;
  companyDomains: string[];
  webmailUrl: string | null;
  gmailConfigured: boolean;
  blocked: boolean;
  suggestedEmail: string;
  /** Admins may read this user's company mailbox. */
  adminVisible: boolean;
  /** Where an admin can view staff company mailboxes. */
  staffMailHref: string | null;
};

export type StaffMailMember = {
  userId: string;
  name: string;
  roleLabel: string;
  mailbox: { id: string; email: string; status: string } | null;
};

export type StaffMailDirectory = { members: StaffMailMember[]; failed: boolean };

export function mailAddress(value: string) {
  return (value.match(/<([^>]+)>/)?.[1] ?? value).trim().toLowerCase();
}

export function mailName(value: string) {
  const name = value.replace(/<[^>]*>/, "").replace(/"/g, "").trim();
  return name || mailAddress(value);
}

/** Splits an address header on commas that are outside quotes. */
export function splitAddresses(value: string) {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of value) {
    if (char === '"') quoted = !quoted;
    if ((char === "," || char === ";") && !quoted) {
      if (current.trim()) out.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}
