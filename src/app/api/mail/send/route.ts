import { z } from "zod";
import type { AuthenticatedProfile } from "@/lib/auth/types";
import { MailError } from "@/lib/email/errors";
import { deleteDraft, getAttachment, getRawMessage, saveDraft, sendMail, type Mailbox } from "@/lib/email/mailbox";
import { escapeHtml, header, parseMessage, type OutgoingMail } from "@/lib/email/mime";
import { gmailId, mailJson, withMailbox } from "@/lib/email/route";
import { MAIL_UPLOAD_LIMIT, mailAddress, splitAddresses } from "@/lib/email/types";
import { createClient } from "@/lib/supabase/server";

const email = z.string().email().max(254);

function addresses(value: string, label: string) {
  const list = [...new Set(splitAddresses(value).map(mailAddress))];
  for (const item of list) {
    if (!email.safeParse(item).success) throw new MailError(`"${item}" in ${label} is not a valid email address.`);
  }
  if (list.length > 50) throw new MailError(`Use at most 50 addresses in ${label}.`);
  return list;
}

function textToHtml(value: string) {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

async function recordLeadMail(box: Mailbox, profile: AuthenticatedProfile, sent: { id: string; threadId: string }, recipients: string[], subject: string, body: string) {
  const supabase = await createClient();
  const filter = recipients.slice(0, 10).map((item) => `student_email.ilike."${item.replace(/["\\]/g, "")}"`).join(",");
  let query = supabase.from("leads").select("id, student_email").or(filter).limit(10);
  if (profile.role === "staff") query = query.eq("assigned_to", profile.id);
  const { data } = await query;
  const lead = data?.find((item) => recipients.includes(String(item.student_email ?? "").trim().toLowerCase()));
  if (!lead) return;
  await supabase.from("comm_email_messages").insert({
    email_account_id: box.id,
    staff_id: profile.id,
    lead_id: lead.id,
    gmail_message_id: sent.id,
    gmail_thread_id: sent.threadId,
    direction: "sent",
    status: "sent",
    sender: box.email,
    recipient: recipients.join(", "),
    subject,
    body_text: body,
    snippet: body.slice(0, 160),
    sent_at: new Date().toISOString(),
  });
  await supabase.from("lead_followups").insert({
    lead_id: lead.id,
    author_id: profile.id,
    interaction_type: "email",
    notes: `Email sent: ${subject}\n\n${body.slice(0, 1500)}`,
    outcome: "sent",
  });
}

export const maxDuration = 60;

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return mailJson({ error: "The email could not be read." }, 400);
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };

  return withMailbox(request, field("account"), async (box, profile) => {
    const mode = field("mode");
    const draftId = field("draftId") ? gmailId(field("draftId")) : undefined;
    if (mode === "discard") {
      if (draftId) await deleteDraft(box, draftId);
      return mailJson({ ok: true });
    }
    const saving = mode === "draft";
    const to = addresses(field("to"), "To");
    const cc = addresses(field("cc"), "Cc");
    const bcc = addresses(field("bcc"), "Bcc");
    const subject = field("subject").trim().slice(0, 500);
    const body = field("body").slice(0, 100_000);
    if (!saving && !to.length) throw new MailError("Add at least one recipient.");
    const sourceId = field("sourceId");
    const kind = field("kind");
    const forwarding = kind === "forward" && Boolean(sourceId);
    if (!saving && !body.trim() && !forwarding) throw new MailError("Write a message before sending.");

    const files = form.getAll("files").filter((item): item is File => typeof item !== "string" && item.size > 0);
    if (files.length > 10) throw new MailError("Attach at most 10 files.");
    if (files.reduce((sum, file) => sum + file.size, 0) > MAIL_UPLOAD_LIMIT) throw new MailError("Attachments can be up to 3 MB in total.");
    const attachments: OutgoingMail["attachments"] = await Promise.all(
      files.map(async (file) => ({ filename: file.name, mimeType: file.type, data: Buffer.from(await file.arrayBuffer()) })),
    );

    let text = body;
    let html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${textToHtml(body)}</div>`;
    let threadId: string | undefined;
    let inReplyTo: string | undefined;
    let references: string | undefined;

    if (sourceId) {
      const raw = await getRawMessage(box, gmailId(sourceId));
      const source = parseMessage(raw);
      if (kind === "reply") {
        threadId = raw.threadId;
        inReplyTo = header(raw.payload, "Message-ID") || undefined;
        references = [header(raw.payload, "References"), inReplyTo].filter(Boolean).join(" ") || undefined;
        const intro = `On ${source.date ? new Date(source.date).toUTCString() : "an earlier date"}, ${source.from} wrote:`;
        text += `\n\n${intro}\n${source.text.split("\n").map((line) => `> ${line}`).join("\n")}`;
        html += `<br><div>${escapeHtml(intro)}</div><blockquote style="margin:0 0 0 8px;padding-left:8px;border-left:2px solid #ccc">${source.html || textToHtml(source.text)}</blockquote>`;
      } else if (kind === "forward") {
        const intro = `---------- Forwarded message ----------\nFrom: ${source.from}\nDate: ${source.date ? new Date(source.date).toUTCString() : ""}\nSubject: ${source.subject}\nTo: ${source.to}`;
        text += `\n\n${intro}\n\n${source.text}`;
        html += `<br><div>${textToHtml(intro)}</div><br>${source.html || textToHtml(source.text)}`;
      } else if (kind === "draft") {
        inReplyTo = header(raw.payload, "In-Reply-To") || undefined;
        references = header(raw.payload, "References") || undefined;
        if (inReplyTo) threadId = raw.threadId;
      }
      if (kind === "forward" || kind === "draft") {
        const keep = new Set(form.getAll("keep").map(String));
        const kept = source.attachments.filter((item) => keep.has(item.partId));
        if (kept.reduce((sum, item) => sum + item.size, 0) + files.reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024) {
          throw new MailError("These attachments are too large to send together.");
        }
        for (const item of kept) attachments.push(await getAttachment(box, raw, item.partId));
      }
    }

    const mail: OutgoingMail = { from: box.email, fromName: profile.fullName, to, cc, bcc, subject, text, html, inReplyTo, references, attachments };

    if (saving) {
      const id = await saveDraft(box, mail, threadId, draftId);
      return mailJson({ ok: true, draftId: id });
    }
    const sent = await sendMail(box, mail, threadId, kind === "reply" && sourceId ? sourceId : undefined);
    if (draftId) await deleteDraft(box, draftId).catch(() => undefined);
    await recordLeadMail(box, profile, sent, [...to, ...cc], subject || "(no subject)", body).catch(() => undefined);
    return mailJson({ ok: true, threadId: sent.threadId });
  });
}
