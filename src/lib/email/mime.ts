import { randomBytes } from "node:crypto";
import type { MailAttachment, MailMessage } from "@/lib/email/types";

export type GmailPart = {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
};

export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
};

export function header(part: GmailPart | undefined, name: string) {
  const wanted = name.toLowerCase();
  return part?.headers?.find((item) => item.name.toLowerCase() === wanted)?.value ?? "";
}

export function decodeEntities(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith("#")) {
      const point = lower.startsWith("#x") ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
    }
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " } as Record<string, string>)[lower] ?? match;
  });
}

export function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  ).replace(/\n{3,}/g, "\n\n").trim();
}

function partText(part: GmailPart) {
  const bytes = Buffer.from(part.body?.data ?? "", "base64url");
  const charset = /charset="?([^";\s]+)/i.exec(header(part, "Content-Type"))?.[1];
  if (charset && !/^utf-?8$/i.test(charset)) {
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch {
      // Fall back to UTF-8.
    }
  }
  return bytes.toString("utf8");
}

export function findPart(part: GmailPart | undefined, partId: string): GmailPart | null {
  if (!part) return null;
  if ((part.partId ?? "") === partId) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, partId);
    if (found) return found;
  }
  return null;
}

export function isAttachment(part: GmailPart) {
  return Boolean(part.filename) && Boolean(part.body?.attachmentId || part.body?.data);
}

export function parseMessage(message: GmailMessage): MailMessage {
  const labels = message.labelIds ?? [];
  let text = "";
  let html = "";
  const attachments: MailAttachment[] = [];
  const walk = (part: GmailPart | undefined) => {
    if (!part) return;
    if (isAttachment(part)) {
      attachments.push({
        partId: part.partId ?? "",
        filename: part.filename ?? "attachment",
        mimeType: part.mimeType ?? "application/octet-stream",
        size: part.body?.size ?? 0,
      });
      return;
    }
    if (part.mimeType === "text/plain" && part.body?.data) text += (text ? "\n" : "") + partText(part);
    if (part.mimeType === "text/html" && part.body?.data) html += partText(part);
    part.parts?.forEach(walk);
  };
  walk(message.payload);
  const payload = message.payload;
  return {
    id: message.id,
    threadId: message.threadId,
    from: header(payload, "From"),
    to: header(payload, "To"),
    cc: header(payload, "Cc"),
    bcc: header(payload, "Bcc"),
    replyTo: header(payload, "Reply-To"),
    subject: header(payload, "Subject") || "(no subject)",
    date: message.internalDate ? new Date(Number(message.internalDate)).toISOString() : null,
    snippet: decodeEntities(message.snippet ?? ""),
    text: text || (html ? htmlToText(html) : ""),
    html,
    unread: labels.includes("UNREAD"),
    starred: labels.includes("STARRED"),
    draft: labels.includes("DRAFT"),
    sent: labels.includes("SENT"),
    attachments,
  };
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function clean(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodeWord(value: string) {
  const safe = clean(value);
  if (/^[\x20-\x7e]*$/.test(safe)) return safe;
  const words: string[] = [];
  let chunk = "";
  for (const char of safe) {
    if (Buffer.byteLength(chunk + char, "utf8") > 45) {
      words.push(chunk);
      chunk = "";
    }
    chunk += char;
  }
  if (chunk) words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${Buffer.from(word, "utf8").toString("base64")}?=`).join("\r\n ");
}

export function encodeFilename(value: string) {
  return encodeURIComponent(value).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function base64Lines(value: Buffer | string) {
  const data = typeof value === "string" ? Buffer.from(value, "utf8") : value;
  return data.toString("base64").replace(/.{76}/g, "$&\r\n");
}

export type OutgoingMail = {
  from: string;
  fromName?: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  html: string;
  messageId?: string;
  inReplyTo?: string;
  references?: string;
  attachments: { filename: string; mimeType: string; data: Buffer }[];
};

export function buildMime(mail: OutgoingMail) {
  const boundary = (name: string) => `gg_${name}_${randomBytes(12).toString("hex")}`;
  const alt = boundary("alt");
  const mixed = boundary("mix");
  const name = mail.fromName ? clean(mail.fromName).replace(/["\\]/g, "") : "";
  const from = name ? `${/^[\x20-\x7e]*$/.test(name) ? `"${name}"` : encodeWord(name)} <${clean(mail.from)}>` : clean(mail.from);
  const headers = [
    `From: ${from}`,
    mail.to.length ? `To: ${mail.to.map(clean).join(", ")}` : "",
    mail.cc.length ? `Cc: ${mail.cc.map(clean).join(", ")}` : "",
    mail.bcc.length ? `Bcc: ${mail.bcc.map(clean).join(", ")}` : "",
    `Subject: ${encodeWord(mail.subject)}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    mail.messageId ? `Message-ID: ${clean(mail.messageId)}` : "",
    mail.inReplyTo ? `In-Reply-To: ${clean(mail.inReplyTo)}` : "",
    mail.references ? `References: ${clean(mail.references)}` : "",
    "MIME-Version: 1.0",
  ].filter(Boolean);

  const body = [
    `--${alt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(mail.text),
    `--${alt}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(mail.html),
    `--${alt}--`,
  ].join("\r\n");

  if (!mail.attachments.length) {
    return [...headers, `Content-Type: multipart/alternative; boundary="${alt}"`, "", body, ""].join("\r\n");
  }

  const files = mail.attachments.map((file) => {
    const filename = clean(file.filename).replace(/["\\/]/g, "_") || "attachment";
    const ascii = filename.replace(/[^\x20-\x7e]/g, "_");
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType) ? file.mimeType : "application/octet-stream";
    return [
      `--${mixed}`,
      `Content-Type: ${type}; name="${ascii}"`,
      `Content-Disposition: attachment; filename="${ascii}"; filename*=UTF-8''${encodeFilename(filename)}`,
      "Content-Transfer-Encoding: base64",
      "",
      base64Lines(file.data),
    ].join("\r\n");
  });

  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
    "",
    `--${mixed}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    "",
    body,
    ...files,
    `--${mixed}--`,
    "",
  ].join("\r\n");
}
