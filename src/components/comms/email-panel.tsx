"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Mail, PenSquare, RefreshCw, Send, Unplug } from "lucide-react";
import {
  disconnectMailAccountAction,
  getGmailConnectUrlAction,
  registerMailboxNoteAction,
  sendLeadEmailAction,
  syncInboxAction,
} from "@/app/email-actions";
import { renderEmailTemplate } from "@/lib/email/templates";
import type { CommEmailMessage, CommEmailTemplate, CommLead, HubMailAccount } from "@/lib/comms/load-hub";

type EmailView = "inbox" | "sent" | "compose" | "drafts" | "account" | "templates";

export function EmailPanel({
  leads,
  mailAccounts,
  messages,
  templates,
  staffName,
  gmailConfigured,
  gmailFlash,
}: {
  leads: CommLead[];
  mailAccounts: HubMailAccount[];
  messages: CommEmailMessage[];
  templates: CommEmailTemplate[];
  staffName: string;
  gmailConfigured: boolean;
  gmailFlash?: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [view, setView] = useState<EmailView>("inbox");
  const [notice, setNotice] = useState<string | null>(
    gmailFlash === "connected"
      ? "Gmail connected successfully."
      : gmailFlash
        ? `Gmail connect status: ${gmailFlash}`
        : null,
  );
  const [registerEmail, setRegisterEmail] = useState("");
  const [leadId, setLeadId] = useState(leads[0]?.id ?? "");
  const [templateId, setTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [selectedThread, setSelectedThread] = useState<string | null>(null);

  const primary = mailAccounts.find((m) => m.status === "connected") ?? mailAccounts[0] ?? null;
  const selectedLead = leads.find((l) => l.id === leadId) ?? null;

  const inbox = useMemo(
    () => messages.filter((m) => m.direction === "received").sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [messages],
  );
  const sent = useMemo(
    () => messages.filter((m) => m.direction === "sent").sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [messages],
  );
  const drafts = useMemo(
    () => messages.filter((m) => m.direction === "draft" || m.status === "draft"),
    [messages],
  );

  const threadMessages = useMemo(() => {
    if (!selectedThread) return [];
    return messages
      .filter((m) => m.gmail_thread_id === selectedThread)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [messages, selectedThread]);

  function run(fn: () => Promise<{ ok: boolean; message: string; authUrl?: string }>) {
    setNotice(null);
    start(async () => {
      const res = await fn();
      setNotice(res.message);
      if (res.authUrl) {
        window.location.href = res.authUrl;
        return;
      }
      if (res.ok) router.refresh();
    });
  }

  function applyTemplate(id: string) {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (!t || !selectedLead) return;
    setSubject(
      renderEmailTemplate(t.subject, {
        lead_name: selectedLead.student_name,
        staff_name: staffName,
        lead_email: selectedLead.student_email,
      }),
    );
    setBody(
      renderEmailTemplate(t.body, {
        lead_name: selectedLead.student_name,
        staff_name: staffName,
        lead_email: selectedLead.student_email,
      }),
    );
  }

  const tabs: Array<{ id: EmailView; label: string; icon: typeof Inbox }> = [
    { id: "inbox", label: "Inbox", icon: Inbox },
    { id: "sent", label: "Sent", icon: Send },
    { id: "compose", label: "Compose", icon: PenSquare },
    { id: "drafts", label: "Drafts", icon: Mail },
    { id: "templates", label: "Templates", icon: Mail },
    { id: "account", label: "Account", icon: Unplug },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Company Email</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {primary
                ? `${primary.email_address} · ${primary.status}`
                : "No company mailbox connected yet."}
            </p>
            {!gmailConfigured ? (
              <p className="mt-2 rounded-lg border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-950 dark:text-amber-100">
                Google OAuth env vars are not set. UI is ready - configure GOOGLE_CLIENT_ID,
                GOOGLE_CLIENT_SECRET, EMAIL_TOKEN_ENCRYPTION_KEY, then Connect Gmail.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
              onClick={() => run(() => getGmailConnectUrlAction())}
            >
              Connect Gmail
            </button>
            {primary ? (
              <button
                type="button"
                disabled={pending}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-50"
                onClick={() => run(() => syncInboxAction(primary.id))}
              >
                <RefreshCw className="size-3.5" />
                Sync inbox
              </button>
            ) : null}
          </div>
        </div>
        {notice ? <p className="mt-3 text-xs font-medium text-[var(--text-secondary)]">{notice}</p> : null}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setView(t.id)}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold ${
              view === t.id
                ? "border-sky-500 text-sky-700"
                : "border-transparent text-[var(--text-muted)]"
            }`}
          >
            <t.icon className="size-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {view === "account" ? (
        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Register your @global-guidance.com address, then complete Google OAuth. Mailboxes are
            created in Google Workspace Admin - not from this CRM.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              className="h-10 min-w-[16rem] flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm"
              placeholder="you@global-guidance.com"
              value={registerEmail}
              onChange={(e) => setRegisterEmail(e.target.value)}
            />
            <button
              type="button"
              disabled={pending}
              className="h-10 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white"
              onClick={() => run(() => registerMailboxNoteAction(registerEmail))}
            >
              Register
            </button>
          </div>
          <ul className="space-y-2">
            {mailAccounts.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
              >
                <span className="text-[var(--text-primary)]">
                  {m.email_address} · {m.provider} · {m.status}
                  {m.last_synced_at
                    ? ` · synced ${new Date(m.last_synced_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}`
                    : ""}
                </span>
                <button
                  type="button"
                  className="text-xs font-semibold text-rose-700"
                  disabled={pending}
                  onClick={() => run(() => disconnectMailAccountAction(m.id))}
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {view === "compose" ? (
        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          {!primary || primary.status !== "connected" ? (
            <p className="text-sm text-amber-800">Connect Gmail OAuth before sending.</p>
          ) : null}
          <label className="block text-xs font-semibold text-[var(--text-muted)]">
            Lead
            <select
              className="mt-1 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm"
              value={leadId}
              onChange={(e) => {
                setLeadId(e.target.value);
                const lead = leads.find((l) => l.id === e.target.value);
                if (lead && templateId) applyTemplate(templateId);
              }}
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.student_name} {l.student_email ? `· ${l.student_email}` : "· no email"}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-[var(--text-secondary)]">
            To: {selectedLead?.student_email || "-"}
          </p>
          <label className="block text-xs font-semibold text-[var(--text-muted)]">
            Template (optional)
            <select
              className="mt-1 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm"
              value={templateId}
              onChange={(e) => applyTemplate(e.target.value)}
            >
              <option value="">No template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.template_name}
                </option>
              ))}
            </select>
          </label>
          <input
            className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm"
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <textarea
            className="min-h-40 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            placeholder="Message"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <button
            type="button"
            disabled={pending || !primary || !leadId}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() =>
              primary &&
              run(() =>
                sendLeadEmailAction({
                  leadId,
                  accountId: primary.id,
                  subject,
                  body,
                  templateId: templateId || null,
                }),
              )
            }
          >
            <Send className="size-4" />
            Send via Gmail
          </button>
        </div>
      ) : null}

      {view === "templates" ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {templates.map((t) => (
            <li key={t.id} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <p className="font-semibold text-[var(--text-primary)]">{t.template_name}</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{t.subject}</p>
              <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                {t.body}
              </p>
              <button
                type="button"
                className="mt-3 text-xs font-semibold text-sky-700"
                onClick={() => {
                  setView("compose");
                  applyTemplate(t.id);
                }}
              >
                Use in compose
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {view === "inbox" || view === "sent" || view === "drafts" ? (
        <div className="grid gap-3 lg:grid-cols-[1fr_1.1fr]">
          <ul className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
            {(view === "inbox" ? inbox : view === "sent" ? sent : drafts).length === 0 ? (
              <li className="px-2 py-8 text-center text-sm text-[var(--text-muted)]">
                No {view} messages yet.
              </li>
            ) : (
              (view === "inbox" ? inbox : view === "sent" ? sent : drafts).map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedThread(m.gmail_thread_id || m.id)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-left hover:border-sky-400"
                  >
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {m.subject || "(no subject)"}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                      {m.direction === "sent" ? `To ${m.recipient}` : `From ${m.sender}`} ·{" "}
                      {m.status}
                    </p>
                  </button>
                </li>
              ))
            )}
          </ul>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Conversation</h3>
            {!selectedThread ? (
              <p className="mt-3 text-sm text-[var(--text-muted)]">Select a message to view the thread.</p>
            ) : threadMessages.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-muted)]">No thread messages.</p>
            ) : (
              <div className="mt-3 space-y-3">
                {threadMessages.map((m) => (
                  <article key={m.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3">
                    <p className="text-xs text-[var(--text-muted)]">
                      {m.direction} · {m.sender} → {m.recipient}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{m.subject}</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                      {m.body_text || m.snippet || "-"}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
