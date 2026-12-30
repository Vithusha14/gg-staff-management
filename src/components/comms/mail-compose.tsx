"use client";

import { useRef, useState, type ReactNode } from "react";
import { FileText, Loader2, Paperclip, Send, Trash2, X } from "lucide-react";
import type { CommEmailTemplate, CommLead } from "@/lib/comms/load-hub";
import { renderEmailTemplate } from "@/lib/email/templates";
import { MAIL_UPLOAD_LIMIT, mailAddress, splitAddresses, type MailAttachment } from "@/lib/email/types";
import { fileSize, mailRequest } from "@/components/comms/mail-client";
import { useMailConfirm } from "@/components/comms/mail-confirm";

export type ComposeDraft = {
  kind: "new" | "reply" | "forward" | "draft";
  to: string;
  cc: string;
  bcc?: string;
  subject: string;
  body: string;
  sourceId?: string;
  draftId?: string;
  quote?: string;
  kept?: MailAttachment[];
};

const field = "w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2">
      <span className="w-14 shrink-0 text-xs font-semibold text-[var(--text-secondary)]">{label}</span>
      {children}
    </label>
  );
}

export function MailCompose({
  accountId,
  from,
  fromAccounts,
  onFromChange,
  initial,
  leads,
  templates,
  staffName,
  onClose,
  onDone,
}: {
  accountId: string;
  from: string;
  fromAccounts?: Array<{ id: string; email: string }>;
  onFromChange?: (accountId: string) => void;
  initial: ComposeDraft;
  leads: CommLead[];
  templates: CommEmailTemplate[];
  staffName: string;
  onClose: () => void;
  onDone: (message: string, threadId?: string) => void;
}) {
  const [to, setTo] = useState(initial.to);
  const [cc, setCc] = useState(initial.cc);
  const [bcc, setBcc] = useState(initial.bcc ?? "");
  const [showCopies, setShowCopies] = useState(Boolean(initial.cc || initial.bcc));
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [files, setFiles] = useState<File[]>([]);
  const [kept, setKept] = useState(initial.kept ?? []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [confirm, confirmDialog] = useMailConfirm();
  const title = { new: "New email", reply: "Reply", forward: "Forward", draft: "Edit draft" }[initial.kind];

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files, ...Array.from(list)];
    if (next.length > 10) return setError("Attach at most 10 files.");
    if (next.reduce((sum, file) => sum + file.size, 0) > MAIL_UPLOAD_LIMIT) return setError("Attachments can be up to 3 MB in total.");
    setError(null);
    setFiles(next);
  }

  async function applyTemplate(id: string) {
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    const recipients = splitAddresses(to).map(mailAddress);
    const lead = leads.find((item) => item.student_email && recipients.includes(item.student_email.trim().toLowerCase()));
    const vars = { lead_name: lead?.student_name, staff_name: staffName, lead_email: lead?.student_email };
    if (body.trim() && !(await confirm({ title: "Use this template?", message: `"${template.template_name}" will replace the message you've written.`, confirmLabel: "Replace", icon: FileText }))) return;
    if (!subject.trim()) setSubject(renderEmailTemplate(template.subject, vars));
    setBody(renderEmailTemplate(template.body, vars));
  }

  async function close() {
    const changed = to !== initial.to || cc !== initial.cc || bcc !== (initial.bcc ?? "") || subject !== initial.subject || body !== initial.body || files.length > 0;
    if (changed && !(await confirm({ title: "Discard this email?", message: "What you've written will be lost. Use Save draft first if you want to keep it.", confirmLabel: "Discard", cancelLabel: "Keep editing", icon: Trash2, danger: true }))) return;
    onClose();
  }

  async function submit(mode: "send" | "draft" | "discard") {
    if (busy) return;
    if (mode === "send" && !to.trim()) return setError("Add at least one recipient.");
    if (mode === "send" && !body.trim() && initial.kind !== "forward") return setError("Write a message before sending.");
    if (mode === "send" && !subject.trim() && !(await confirm({ title: "Send without a subject?", message: "Adding a subject helps people know what this email is about.", confirmLabel: "Send anyway", cancelLabel: "Go back", icon: Send }))) return;
    if (mode === "discard" && !(await confirm({ title: "Discard this draft?", message: "This draft will be removed from your mailbox.", confirmLabel: "Discard", cancelLabel: "Keep draft", icon: Trash2, danger: true }))) return;
    setBusy(mode);
    setError(null);
    const form = new FormData();
    form.set("account", accountId);
    form.set("mode", mode);
    form.set("kind", initial.kind);
    form.set("to", to);
    form.set("cc", cc);
    form.set("bcc", bcc);
    form.set("subject", subject);
    form.set("body", body);
    if (initial.sourceId) form.set("sourceId", initial.sourceId);
    if (initial.draftId) form.set("draftId", initial.draftId);
    files.forEach((file) => form.append("files", file));
    kept.forEach((file) => form.append("keep", file.partId));
    try {
      const result = await mailRequest<{ threadId?: string }>("/api/mail/send", { method: "POST", body: form });
      onDone(mode === "send" ? "Email sent." : mode === "draft" ? "Draft saved." : "Draft discarded.", result.threadId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The email could not be sent.");
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      {confirmDialog}
      <form
        className="flex max-h-[95vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-2xl sm:rounded-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          void submit("send");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
        }}
      >
        <header className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
            {fromAccounts && fromAccounts.length > 1 && onFromChange ? (
              <label className="mt-1 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                From
                <select
                  aria-label="Send from"
                  className="max-w-[16rem] rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)]"
                  value={accountId}
                  onChange={(event) => onFromChange(event.target.value)}
                >
                  {fromAccounts.map((item) => (
                    <option key={item.id} value={item.id}>{item.email}</option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="truncate text-xs text-[var(--text-muted)]">From {from}</p>
            )}
          </div>
          <button type="button" aria-label="Close" disabled={Boolean(busy)} onClick={() => void close()} className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"><X className="size-4" /></button>
        </header>
        <div className="space-y-2 overflow-y-auto p-4">
          <div className="flex gap-2">
            <Row label="To"><input aria-label="To" className={field} placeholder="name@example.com" value={to} onChange={(event) => setTo(event.target.value)} list="gg-mail-leads" autoFocus={!initial.to} /></Row>
            <datalist id="gg-mail-leads">
              {leads.filter((lead) => lead.student_email).map((lead) => <option key={lead.id} value={lead.student_email ?? ""}>{lead.student_name}</option>)}
            </datalist>
            {!showCopies ? <button type="button" onClick={() => setShowCopies(true)} className="shrink-0 px-2 text-xs font-semibold text-[var(--accent)]">Cc / Bcc</button> : null}
          </div>
          {showCopies ? (
            <>
              <Row label="Cc"><input aria-label="Cc" className={field} value={cc} onChange={(event) => setCc(event.target.value)} /></Row>
              <Row label="Bcc"><input aria-label="Bcc" className={field} value={bcc} onChange={(event) => setBcc(event.target.value)} /></Row>
            </>
          ) : null}
          <Row label="Subject"><input aria-label="Subject" className={field} maxLength={500} value={subject} onChange={(event) => setSubject(event.target.value)} /></Row>
          {templates.length ? (
            <select aria-label="Use a template" className={field} value="" onChange={(event) => void applyTemplate(event.target.value)}>
              <option value="">Use a template…</option>
              {templates.map((item) => <option key={item.id} value={item.id}>{item.template_name}</option>)}
            </select>
          ) : null}
          <textarea aria-label="Message" className={`${field} min-h-48 resize-y`} placeholder="Write your message" value={body} onChange={(event) => setBody(event.target.value)} autoFocus={Boolean(initial.to)} />
          {initial.quote ? (
            <details className="rounded-xl bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              <summary className="cursor-pointer font-semibold">Original message will be included</summary>
              <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap">{initial.quote}</p>
            </details>
          ) : null}
          {files.length || kept.length ? (
            <ul className="flex flex-wrap gap-2">
              {kept.map((file) => (
                <li key={`k${file.partId}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-3 py-1 text-xs text-[var(--text-primary)]">
                  <span className="truncate">{file.filename}</span> <span className="text-[var(--text-muted)]">{fileSize(file.size)}</span>
                  <button type="button" aria-label={`Remove ${file.filename}`} onClick={() => setKept(kept.filter((item) => item.partId !== file.partId))}><X className="size-3" /></button>
                </li>
              ))}
              {files.map((file, index) => (
                <li key={`f${index}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-3 py-1 text-xs text-[var(--text-primary)]">
                  <span className="truncate">{file.name}</span> <span className="text-[var(--text-muted)]">{fileSize(file.size)}</span>
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, at) => at !== index))}><X className="size-3" /></button>
                </li>
              ))}
            </ul>
          ) : null}
          {error ? <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p> : null}
        </div>
        <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] px-4 py-3">
          <button type="submit" disabled={Boolean(busy)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-60">
            {busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send
          </button>
          <input ref={picker} type="file" multiple hidden onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
          <button type="button" onClick={() => picker.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)]"><Paperclip className="size-3.5" /> Attach</button>
          <button type="button" disabled={Boolean(busy)} onClick={() => void submit("draft")} className="inline-flex h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-60">{busy === "draft" ? "Saving…" : "Save draft"}</button>
          {initial.draftId ? (
            <button type="button" disabled={Boolean(busy)} onClick={() => void submit("discard")} className="ml-auto inline-flex h-9 items-center gap-1.5 px-2 text-xs font-semibold text-rose-600"><Trash2 className="size-3.5" /> Discard</button>
          ) : null}
        </footer>
      </form>
    </div>
  );
}
