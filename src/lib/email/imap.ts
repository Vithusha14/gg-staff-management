import "server-only";

import { randomUUID } from "node:crypto";
import { ImapFlow, type FetchMessageObject, type ImapFlowError, type ListResponse, type MessageAddressObject, type MessageStructureObject, type SearchObject } from "imapflow";
import { createTransport } from "nodemailer";
import { getCompanyMailConfig } from "@/lib/email/config";
import { MailError } from "@/lib/email/errors";
import { buildMime, htmlToText, type GmailMessage, type GmailPart, type OutgoingMail } from "@/lib/email/mime";
import type { MailAction, MailFolder, MailThreadSummary } from "@/lib/email/types";
import { createAdminClient } from "@/lib/supabase/admin";

const PAGE_SIZE = 20;
const TEXT_LIMIT = 1024 * 1024;
const ATTACHMENT_LIMIT = 40 * 1024 * 1024;

const FOLDERS = {
  i: { use: "\\Inbox", name: "INBOX" },
  s: { use: "\\Sent", name: "Sent" },
  d: { use: "\\Drafts", name: "Drafts" },
  a: { use: "\\Archive", name: "Archive" },
  j: { use: "\\Junk", name: "Junk" },
  t: { use: "\\Trash", name: "Trash" },
} as const;
type FolderKey = keyof typeof FOLDERS;

export type ImapMailbox = {
  provider: "imap";
  id: string;
  email: string;
  password: string;
  readOnly?: boolean;
  session?: Promise<{ client: ImapFlow; folders: Map<FolderKey, string> }>;
};

export function isAuthFailure(cause: unknown) {
  const error = cause as ImapFlowError | undefined;
  return Boolean(error?.authenticationFailed) || error?.serverResponseCode === "AUTHENTICATIONFAILED";
}

function imapClient(email: string, password: string) {
  const config = getCompanyMailConfig();
  const secure = config.imapPort === 993;
  const client = new ImapFlow({
    host: config.imapHost,
    port: config.imapPort,
    secure,
    ...(secure ? {} : { doSTARTTLS: true }),
    auth: { user: email, pass: password },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 12_000,
    greetingTimeout: 10_000,
    socketTimeout: 45_000,
    maxLiteralSize: 64 * 1024 * 1024,
  });
  client.on("error", () => undefined);
  return client;
}

function smtpTransport(email: string, password: string) {
  const config = getCompanyMailConfig();
  const secure = config.smtpPort === 465;
  return createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure,
    requireTLS: !secure,
    auth: { user: email, pass: password },
    connectionTimeout: 12_000,
    greetingTimeout: 10_000,
    socketTimeout: 45_000,
  });
}

export async function verifyImapLogin(email: string, password: string) {
  const client = imapClient(email, password);
  try {
    await client.connect();
  } catch (cause) {
    client.close();
    if (isAuthFailure(cause)) throw new MailError("That email address or password is incorrect.");
    console.error("Company mail login failed.", (cause as ImapFlowError).code ?? "unknown");
    throw new MailError("The company mail server could not be reached. Try again.", 502);
  }
  await client.logout().catch(() => client.close());

  const smtp = smtpTransport(email, password);
  try {
    await smtp.verify();
  } catch (cause) {
    const error = cause as { code?: string; responseCode?: number };
    if (error.code === "EAUTH") throw new MailError("This mailbox cannot send email with that password.");
    console.error("Company SMTP check failed.", error.code ?? "unknown");
    throw new MailError("The company mail server is not accepting outgoing email right now. Try again.", 502);
  } finally {
    smtp.close();
  }
}

function findFolders(list: ListResponse[]) {
  const folders = new Map<FolderKey, string>([["i", "INBOX"]]);
  const usable = list.filter((item) => !item.flags.has("\\Noselect") && !item.flags.has("\\NonExistent"));
  for (const [key, folder] of Object.entries(FOLDERS) as [FolderKey, (typeof FOLDERS)[FolderKey]][]) {
    if (key === "i") continue;
    const match = usable.find((item) => item.specialUse === folder.use) ?? usable.find((item) => item.name.toLowerCase() === folder.name.toLowerCase());
    if (match) folders.set(key, match.path);
  }
  return folders;
}

async function expire(box: ImapMailbox) {
  await createAdminClient()?.from("comm_mail_accounts").update({ status: "error", sync_status: "needs_reauth", updated_at: new Date().toISOString() }).eq("id", box.id).eq("provider", "imap");
  return new MailError("Your email password was rejected. Connect your email again.", 409, true);
}

function session(box: ImapMailbox) {
  box.session ??= (async () => {
    const client = imapClient(box.email, box.password);
    if (box.readOnly) readOnlyClients.add(client);
    try {
      await client.connect();
      return { client, folders: findFolders(await client.list({ listOnly: true })) };
    } catch (cause) {
      client.close();
      if (isAuthFailure(cause)) throw await expire(box);
      console.error("Company mail connection failed.", (cause as ImapFlowError).code ?? "unknown");
      throw new MailError("The company mail server could not be reached. Try again.", 502);
    }
  })();
  return box.session;
}

export async function closeImap(box: ImapMailbox) {
  if (!box.session) return;
  const open = await box.session.catch(() => null);
  if (!open) return;
  const timer = setTimeout(() => open.client.close(), 3_000);
  await open.client.logout().catch(() => open.client.close());
  clearTimeout(timer);
}

const readOnlyClients = new WeakSet<ImapFlow>();

async function ensureFolder(box: ImapMailbox, key: FolderKey) {
  if (box.readOnly) throw new MailError("This mailbox is view only.", 403);
  const { client, folders } = await session(box);
  const existing = folders.get(key);
  if (existing) return existing;
  const created = await client.mailboxCreate(FOLDERS[key].name);
  folders.set(key, created.path);
  return created.path;
}

async function inFolder<T>(client: ImapFlow, path: string, work: (validity: bigint, exists: number) => Promise<T>) {
  const lock = await client.getMailboxLock(path, { readOnly: readOnlyClients.has(client) });
  try {
    const mailbox = client.mailbox;
    if (!mailbox) throw new MailError("That folder is no longer available.", 404);
    return await work(mailbox.uidValidity, mailbox.exists);
  } finally {
    lock.release();
  }
}

type Ref = { key: FolderKey; validity: bigint; uid: number };

function encodeRef(ref: Ref) {
  return `${ref.key}_${ref.validity}_${ref.uid}`;
}

function decodeRef(id: string): Ref {
  const match = /^([isdajt])_(\d{1,20})_(\d{1,10})$/.exec(id);
  if (!match) throw new MailError("Choose an email.");
  return { key: match[1] as FolderKey, validity: BigInt(match[2]!), uid: Number(match[3]) };
}

async function withMessage<T>(box: ImapMailbox, id: string, work: (client: ImapFlow, ref: Ref) => Promise<T>) {
  const ref = decodeRef(id);
  const { client, folders } = await session(box);
  const path = folders.get(ref.key);
  if (!path) throw new MailError("That email is no longer available.", 404);
  return inFolder(client, path, async (validity) => {
    if (validity !== ref.validity) throw new MailError("That email is no longer available. Refresh your mailbox.", 404);
    return work(client, ref);
  });
}

function addressLine(list?: MessageAddressObject[]) {
  return (list ?? [])
    .filter((item) => item.address?.includes("@"))
    .map((item) => {
      const name = item.name?.replace(/["<>\r\n]/g, "").trim();
      return name && name !== item.address ? `"${name}" <${item.address}>` : item.address!;
    })
    .join(", ");
}

function dateOf(message: FetchMessageObject) {
  const value = message.internalDate ?? message.envelope?.date;
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

function partName(node: MessageStructureObject) {
  return (node.dispositionParameters?.filename || node.parameters?.name || "").trim();
}

function isFile(node: MessageStructureObject) {
  if (node.childNodes?.length) return false;
  const type = node.type.toLowerCase();
  if (type === "message/rfc822") return true;
  return node.disposition?.toLowerCase() === "attachment" || Boolean(partName(node));
}

function leaves(node: MessageStructureObject | undefined, out: MessageStructureObject[] = []) {
  if (!node) return out;
  if (node.childNodes?.length && node.type.toLowerCase() !== "message/rfc822") node.childNodes.forEach((child) => leaves(child, out));
  else out.push(node);
  return out;
}

function isVisibleFile(node: MessageStructureObject) {
  // Embedded logos referenced by the email body are not listed as files.
  return isFile(node) && !(node.id && node.disposition?.toLowerCase() !== "attachment" && node.type.toLowerCase().startsWith("image/"));
}

function fileName(node: MessageStructureObject) {
  const given = partName(node);
  if (given) return given;
  if (node.type.toLowerCase() === "message/rfc822") return `${node.envelope?.subject || "message"}.eml`;
  return `attachment-${node.part || "1"}`;
}

function fileSizeOf(node: MessageStructureObject) {
  const size = node.size ?? 0;
  return node.encoding?.toLowerCase() === "base64" ? Math.floor((size * 3) / 4) : size;
}

function decodePreview(bytes: Buffer, node: MessageStructureObject) {
  const encoding = node.encoding?.toLowerCase();
  let data = bytes;
  if (encoding === "base64") {
    const clean = bytes.toString("latin1").replace(/[^A-Za-z0-9+/]/g, "");
    data = Buffer.from(clean.slice(0, clean.length - (clean.length % 4)), "base64");
  } else if (encoding === "quoted-printable") {
    const text = bytes.toString("latin1").replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    data = Buffer.from(text, "latin1");
  }
  let value: string;
  try {
    value = new TextDecoder(node.parameters?.charset || "utf-8").decode(data);
  } catch {
    value = data.toString("utf8");
  }
  if (node.type.toLowerCase() === "text/html") value = htmlToText(value);
  return value.replace(/\s+/g, " ").trim().slice(0, 180);
}

function textNode(nodes: MessageStructureObject[], type: string) {
  return nodes.find((node) => node.type.toLowerCase() === type && !isFile(node));
}

const META = { uid: true, flags: true, envelope: true, bodyStructure: true, internalDate: true, size: true };

async function listFolder(client: ImapFlow, key: FolderKey, path: string, query: string, starred: boolean, skip: number, take: number) {
  return inFolder(client, path, async (validity, exists) => {
    const empty = (total: number) => ({ total, items: [] as MailThreadSummary[] });
    if (!exists) return empty(0);
    let total: number;
    let rows: FetchMessageObject[];
    if (starred || query) {
      const search: SearchObject = {};
      if (starred) search.flagged = true;
      if (query) search.text = query;
      const found = await client.search(search, { uid: true });
      if (!found) throw new MailError("That search could not be completed. Try different words.");
      found.sort((x, y) => y - x);
      total = found.length;
      const uids = found.slice(skip, skip + take);
      if (!uids.length) return empty(total);
      rows = await client.fetchAll(uids, META, { uid: true });
    } else {
      total = exists;
      const end = exists - skip;
      if (end < 1) return empty(total);
      rows = await client.fetchAll(`${Math.max(1, end - take + 1)}:${end}`, META);
    }
    const previews = new Map<number, string>();
    const groups = new Map<string, number[]>();
    const chosen = new Map<number, MessageStructureObject>();
    for (const row of rows) {
      const nodes = leaves(row.bodyStructure);
      const node = textNode(nodes, "text/plain") ?? textNode(nodes, "text/html");
      if (!node) continue;
      const part = node.part || "1";
      chosen.set(row.uid, node);
      groups.set(part, [...(groups.get(part) ?? []), row.uid]);
    }
    for (const [part, ids] of groups) {
      const bodies = await client.fetchAll(ids, { uid: true, bodyParts: [{ key: part, maxLength: 2048 }] }, { uid: true });
      for (const body of bodies) {
        const bytes = body.bodyParts?.get(part);
        const node = chosen.get(body.uid);
        if (bytes && node) previews.set(body.uid, decodePreview(bytes, node));
      }
    }
    const items = rows.map<MailThreadSummary>((row) => ({
      id: encodeRef({ key, validity, uid: row.uid }),
      subject: row.envelope?.subject || "(no subject)",
      from: addressLine(row.envelope?.from),
      to: addressLine(row.envelope?.to),
      snippet: previews.get(row.uid) ?? "",
      date: dateOf(row),
      count: 1,
      unread: !row.flags?.has("\\Seen"),
      starred: Boolean(row.flags?.has("\\Flagged")),
      hasAttachment: leaves(row.bodyStructure).some(isVisibleFile),
    }));
    return { total, items };
  });
}

const VIEWS: Record<MailFolder, FolderKey[]> = {
  inbox: ["i"],
  starred: ["i", "s", "a"],
  sent: ["s"],
  drafts: ["d"],
  all: ["i", "s", "a"],
  archived: ["a"],
  spam: ["j"],
  trash: ["t"],
};

export async function listImapThreads(box: ImapMailbox, folder: MailFolder, query: string, page?: string) {
  const { client, folders } = await session(box);
  const keys = VIEWS[folder].filter((key) => folders.has(key));
  const limit = keys.length > 1 ? 500 : 50_000;
  const offset = Math.min(Math.max(Number.parseInt(page ?? "0", 10) || 0, 0), limit);
  const skip = keys.length > 1 ? 0 : offset;
  let total = 0;
  const items: MailThreadSummary[] = [];
  for (const key of keys) {
    const result = await listFolder(client, key, folders.get(key)!, query, folder === "starred", skip, offset - skip + PAGE_SIZE);
    total += result.total;
    items.push(...result.items);
  }
  items.sort((x, y) => (y.date ?? "").localeCompare(x.date ?? ""));
  const status = await client.status("INBOX", { unseen: true });
  const next = offset + PAGE_SIZE;
  return {
    threads: items.slice(offset - skip, next - skip),
    nextPage: next < total && next <= limit ? String(next) : null,
    unread: status ? status.unseen ?? 0 : 0,
  };
}

async function downloadPart(client: ImapFlow, uid: number, part: string, maxBytes: number, decodeText = true) {
  const result = await client.download(uid, part, { uid: true, maxBytes, decodeText, chunkSize: 256 * 1024 });
  if (!result.content) throw new MailError("That part of the email is no longer available.", 404);
  const chunks: Buffer[] = [];
  for await (const chunk of result.content) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function rawHeader(headers: Buffer | undefined, name: string) {
  const text = headers?.toString("utf8").replace(/\r?\n[ \t]+/g, " ") ?? "";
  const line = text.split(/\r?\n/).find((item) => item.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  return line ? line.slice(line.indexOf(":") + 1).trim() : "";
}

async function loadMessage(client: ImapFlow, ref: Ref): Promise<GmailMessage> {
  const row = await client.fetchOne(ref.uid, { ...META, headers: ["references", "in-reply-to", "message-id"] }, { uid: true });
  if (!row || !row.uid) throw new MailError("That email is no longer available.", 404);
  const id = encodeRef(ref);
  const env = row.envelope ?? {};
  const nodes = leaves(row.bodyStructure);
  const parts: GmailPart[] = [];
  for (const type of ["text/plain", "text/html"]) {
    const node = textNode(nodes, type);
    if (!node) continue;
    const data = await downloadPart(client, ref.uid, node.part || "1", TEXT_LIMIT);
    parts.push({ partId: node.part || "1", mimeType: type, headers: [{ name: "Content-Type", value: `${type}; charset=utf-8` }], body: { data: data.toString("base64url"), size: data.length } });
  }
  for (const node of nodes.filter(isVisibleFile)) {
    const part = node.part || "1";
    parts.push({ partId: part, mimeType: node.type, filename: fileName(node), body: { attachmentId: part, size: fileSizeOf(node) } });
  }
  const flags = row.flags ?? new Set<string>();
  const labels: string[] = [];
  if (!flags.has("\\Seen")) labels.push("UNREAD");
  if (flags.has("\\Flagged")) labels.push("STARRED");
  if (ref.key === "d") labels.push("DRAFT");
  if (ref.key === "s") labels.push("SENT");
  const headers: Record<string, string> = {
    From: addressLine(env.from),
    To: addressLine(env.to),
    Cc: addressLine(env.cc),
    Bcc: addressLine(env.bcc),
    "Reply-To": addressLine(env.replyTo),
    Subject: env.subject ?? "",
    "Message-ID": env.messageId || rawHeader(row.headers, "Message-ID"),
    "In-Reply-To": env.inReplyTo || rawHeader(row.headers, "In-Reply-To"),
    References: rawHeader(row.headers, "References"),
  };
  const date = dateOf(row);
  return {
    id,
    threadId: id,
    labelIds: labels,
    internalDate: date ? String(new Date(date).getTime()) : undefined,
    payload: { partId: "", mimeType: "multipart/mixed", headers: Object.entries(headers).filter(([, value]) => value).map(([name, value]) => ({ name, value })), parts },
  };
}

export function getImapMessage(box: ImapMailbox, id: string) {
  return withMessage(box, id, (client, ref) => loadMessage(client, ref));
}

function messageIds(value: string) {
  return value.match(/<[^<>\s"]{1,250}>/g) ?? [];
}

/** The opened email with nearby replies from Inbox, Sent and Archive. */
export async function getImapThread(box: ImapMailbox, id: string) {
  const ref = decodeRef(id);
  const opened = await getImapMessage(box, id);
  if (!["i", "s", "a"].includes(ref.key)) return [opened];
  const value = (name: string) => opened.payload?.headers?.find((item) => item.name === name)?.value ?? "";
  const own = messageIds(value("Message-ID"))[0];
  const parents = [...messageIds(value("References")), ...messageIds(value("In-Reply-To"))];
  const root = conversationRoot(own, parents);
  if (!own || !root) return [opened];

  const { client, folders } = await session(box);
  const related: GmailMessage[] = [];
  for (const key of ["i", "s", "a"] as FolderKey[]) {
    const path = folders.get(key);
    if (!path) continue;
    await inFolder(client, path, async (validity, exists) => {
      if (!exists) return;
      const found = (await client.search({ or: [{ header: { "message-id": root } }, { header: { references: root } }, { header: { "in-reply-to": own } }] }, { uid: true })) || [];
      const uids = found.filter((uid) => !(key === ref.key && uid === ref.uid)).sort((x, y) => x - y).slice(-4);
      for (const uid of uids) related.push(await loadMessage(client, { key, validity, uid }));
    }).catch((cause) => {
      if (cause instanceof MailError) return;
      throw cause;
    });
  }
  const time = (item: GmailMessage) => Number(item.internalDate ?? 0);
  const nearby = related.sort((x, y) => time(y) - time(x)).slice(0, 7);
  return [...nearby, opened].sort((x, y) => time(x) - time(y));
}

export function getImapAttachment(box: ImapMailbox, message: GmailMessage, partId: string) {
  const part = message.payload?.parts?.find((item) => item.partId === partId && item.filename);
  if (!part) throw new MailError("That attachment is no longer available.", 404);
  if ((part.body?.size ?? 0) > ATTACHMENT_LIMIT) throw new MailError("This attachment is too large to open here. Open it in webmail.", 413);
  return withMessage(box, message.id, async (client, ref) => ({
    filename: part.filename ?? "attachment",
    mimeType: part.mimeType ?? "application/octet-stream",
    data: await downloadPart(client, ref.uid, partId, ATTACHMENT_LIMIT + 1, false),
  }));
}

function conversationRoot(own: string | undefined, parents: string[]) {
  return own ? parents[0] ?? own : undefined;
}

async function markConversationRead(box: ImapMailbox, id: string) {
  const opened = decodeRef(id);
  if (!["i", "s", "a"].includes(opened.key)) return;
  const ids = await withMessage(box, id, async (client, ref) => {
    const row = await client.fetchOne(ref.uid, { uid: true, headers: ["references", "in-reply-to", "message-id"] }, { uid: true });
    if (!row) return null;
    const own = messageIds(rawHeader(row.headers, "Message-ID"))[0];
    const root = conversationRoot(own, [...messageIds(rawHeader(row.headers, "References")), ...messageIds(rawHeader(row.headers, "In-Reply-To"))]);
    return own && root ? { own, root } : null;
  });
  if (!ids) return;
  const { client, folders } = await session(box);
  for (const key of ["i", "a"] as FolderKey[]) {
    const path = folders.get(key);
    if (!path) continue;
    await inFolder(client, path, async (_, exists) => {
      if (!exists) return;
      const found = (await client.search({ seen: false, or: [{ header: { "message-id": ids.root } }, { header: { references: ids.root } }, { header: { "in-reply-to": ids.own } }] }, { uid: true })) || [];
      if (found.length) await client.messageFlagsAdd(found.slice(-20), ["\\Seen"], { uid: true });
    });
  }
}

export async function updateImapThread(box: ImapMailbox, id: string, action: MailAction) {
  if (action === "read") await markConversationRead(box, id).catch(() => undefined);
  const moves: Partial<Record<MailAction, FolderKey>> = { archive: "a", inbox: "i", spam: "j", trash: "t", restore: "i" };
  const target = moves[action];
  const destination = target ? await ensureFolder(box, target) : null;
  await withMessage(box, id, async (client, ref) => {
    const opts = { uid: true };
    let ok: unknown;
    if (destination) ok = ref.key === target ? true : await client.messageMove(ref.uid, destination, opts);
    else if (action === "read") ok = await client.messageFlagsAdd(ref.uid, ["\\Seen"], opts);
    else if (action === "unread") ok = await client.messageFlagsRemove(ref.uid, ["\\Seen"], opts);
    else if (action === "star") ok = await client.messageFlagsAdd(ref.uid, ["\\Flagged"], opts);
    else if (action === "unstar") ok = await client.messageFlagsRemove(ref.uid, ["\\Flagged"], opts);
    if (!ok) throw new MailError("The email could not be updated. Try again.", 502);
  });
}

function newMessageId(email: string) {
  return `<${randomUUID()}@${email.split("@")[1] || "localhost"}>`;
}

async function append(box: ImapMailbox, key: "s" | "d", mime: string, messageId: string, flags: string[]) {
  const { client } = await session(box);
  const path = await ensureFolder(box, key);
  const result = await client.append(path, Buffer.from(mime, "utf8"), flags);
  if (!result) throw new MailError("The email could not be saved in your mailbox.", 502);
  if (result.uid && result.uidValidity) return encodeRef({ key, validity: result.uidValidity, uid: result.uid });
  return inFolder(client, path, async (validity) => {
    const found = (await client.search({ header: { "message-id": messageId } }, { uid: true })) || [];
    const uid = found[found.length - 1];
    return uid ? encodeRef({ key, validity, uid }) : null;
  });
}

export async function deleteImapDraft(box: ImapMailbox, id: string) {
  if (decodeRef(id).key !== "d") throw new MailError("That email is not a draft.");
  await withMessage(box, id, async (client, ref) => {
    await client.messageDelete(ref.uid, { uid: true });
  });
}

export async function saveImapDraft(box: ImapMailbox, mail: OutgoingMail, draftId?: string) {
  const messageId = newMessageId(box.email);
  const saved = await append(box, "d", buildMime({ ...mail, messageId }), messageId, ["\\Draft", "\\Seen"]);
  if (draftId) await deleteImapDraft(box, draftId).catch(() => undefined);
  return saved;
}

export async function sendImapMail(box: ImapMailbox, mail: OutgoingMail, replyTo?: string) {
  const messageId = newMessageId(box.email);
  const recipients = [...new Set([...mail.to, ...mail.cc, ...mail.bcc])];
  const smtp = smtpTransport(box.email, box.password);
  try {
    const result = await smtp.sendMail({
      envelope: { from: box.email, to: recipients },
      raw: Buffer.from(buildMime({ ...mail, bcc: [], messageId }), "utf8"),
    });
    if (!result.accepted?.length) throw new MailError("The mail server rejected these recipients.");
  } catch (cause) {
    if (cause instanceof MailError) throw cause;
    const error = cause as { code?: string; response?: string };
    if (error.code === "EAUTH") throw await expire(box);
    if (error.code === "EENVELOPE") throw new MailError("The mail server rejected one of the recipients.");
    console.error("Company mail send failed.", error.code ?? "unknown");
    throw new MailError("The email could not be sent. Try again.", 502);
  } finally {
    smtp.close();
  }
  if (replyTo) {
    await withMessage(box, replyTo, (client, ref) => client.messageFlagsAdd(ref.uid, ["\\Answered"], { uid: true })).catch(() => undefined);
  }
  await append(box, "s", buildMime({ ...mail, messageId }), messageId, ["\\Seen"]).catch(() => {
    console.error("Sent email could not be copied to the Sent folder.");
  });
  return { id: messageId, threadId: replyTo ?? "" };
}
