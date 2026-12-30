"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Archive, ArrowLeft, FileText, Forward, Inbox, Loader2, LogOut, Mail, MailOpen, Paperclip,
  PenSquare, RefreshCw, Reply, ReplyAll, Search, Send, ShieldAlert, Star, Trash2, Undo2, Unplug,
} from "lucide-react";
import { disconnectMailAccountAction, getGmailConnectUrlAction } from "@/app/email-actions";
import { mailDate, mailRequest } from "@/components/comms/mail-client";
import { MailCompose, type ComposeDraft } from "@/components/comms/mail-compose";
import { useMailConfirm } from "@/components/comms/mail-confirm";
import { MailConnect } from "@/components/comms/mail-connect";
import type { CommEmailTemplate, CommLead, HubMailAccount } from "@/lib/comms/load-hub";
import { mailAddress, mailName, splitAddresses, type MailAction, type MailFolder, type MailMessage, type MailSetup, type MailThread, type MailThreadSummary } from "@/lib/email/types";

const FOLDERS: { id: MailFolder; label: string; icon: typeof Inbox }[] = [
  { id: "inbox", label: "All Inbox", icon: Inbox },
  { id: "starred", label: "Starred", icon: Star },
  { id: "sent", label: "Sent", icon: Send },
  { id: "drafts", label: "Drafts", icon: FileText },
  { id: "archived", label: "Archived", icon: Archive },
  { id: "spam", label: "Spam", icon: ShieldAlert },
  { id: "trash", label: "Trash", icon: Trash2 },
];

const FLASH: Record<string, string> = {
  connected: "Gmail connected.",
  denied: "Gmail connection was cancelled.",
  domain: "That Google account can't be connected here.",
  scope: "Gmail access wasn't allowed. Click Connect Gmail again and tick \"Read, compose, and send emails from your Gmail account\" before continuing.",
  expired: "That connection attempt expired. Try again.",
  state: "That connection attempt could not be verified. Try again.",
  impersonation_blocked: "Email is unavailable during impersonation.",
};

type UnifiedThread = MailThreadSummary & { accountId: string; accountEmail: string; key: string };
type Listing = {
  threads: UnifiedThread[];
  unread: number;
  accounts: Array<{ id: string; email_address: string; provider: string; status: string }>;
  errors: Array<{ accountId: string; email: string; message: string }>;
};
type OpenThread = MailThread & { draftId: string | null };

const blank: ComposeDraft = { kind: "new", to: "", cc: "", subject: "", body: "" };
const card = "rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]";
const tool = "inline-flex size-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50";

export function UnifiedEmailPanel({
  leads,
  mailAccounts,
  templates,
  staffName,
  mailSetup,
  gmailFlash,
  homeHref,
}: {
  leads: CommLead[];
  mailAccounts: HubMailAccount[];
  templates: CommEmailTemplate[];
  staffName: string;
  mailSetup: MailSetup;
  gmailFlash?: string | null;
  homeHref: string;
}) {
  const router = useRouter();
  const [confirm, confirmDialog] = useMailConfirm();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(gmailFlash ? FLASH[gmailFlash] ?? "Gmail could not be connected. Try again." : null);
  const [adding, setAdding] = useState(false);
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [accountFilter, setAccountFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<UnifiedThread | null>(null);
  const [thread, setThread] = useState<OpenThread | null>(null);
  const [compose, setCompose] = useState<ComposeDraft | null>(null);
  const [fromId, setFromId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const usable = (item: HubMailAccount) =>
    (item.provider === "imap" && mailSetup.companyConfigured) || (item.provider === "gmail" && mailSetup.gmailConfigured);
  const connected = mailAccounts.filter((item) => item.status === "connected" && usable(item));
  const expired = mailAccounts.filter((item) => item.status !== "connected");
  const fromAccount = connected.find((item) => item.id === fromId) ?? connected[0] ?? null;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ folder, q: query, account: accountFilter });
    mailRequest<Listing>(`/api/mail/unified?${params}`, { signal: controller.signal })
      .then((data) => {
        setListing(data);
        setError(null);
        setLoading(false);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Email could not be loaded.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [accountFilter, folder, query, tick]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((value) => value + 1);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    mailRequest<OpenThread>(`/api/mail/thread?account=${selected.accountId}&id=${selected.id}`)
      .then((data) => {
        if (cancelled) return;
        setThread(data);
        if (data.messages.some((message) => message.unread)) {
          void mailRequest("/api/mail/thread", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ account: selected.accountId, id: selected.id, action: "read" }),
          }).catch(() => undefined);
        }
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "This email could not be opened.");
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  if (mailSetup.blocked) {
    return <p className={`${card} px-6 py-12 text-center text-sm text-[var(--text-secondary)]`}>Email is private and cannot be opened during impersonation.</p>;
  }

  function connectGoogle() {
    setNotice(null);
    start(async () => {
      const result = await getGmailConnectUrlAction();
      if (result.ok && result.authUrl) window.location.href = result.authUrl;
      else setNotice(result.message);
    });
  }

  async function disconnect(target: HubMailAccount) {
    const ok = await confirm({
      title: "Disconnect this mailbox?",
      message: <><span className="font-semibold text-[var(--text-primary)]">{target.email_address}</span> will be removed from this unified inbox. Other connected accounts stay in place. Emails stay in the original mailbox.</>,
      confirmLabel: "Disconnect",
      icon: Unplug,
      danger: true,
    });
    if (!ok) return;
    start(async () => {
      const result = await disconnectMailAccountAction(target.id);
      setNotice(result.message);
      if (result.ok) {
        setSelected(null);
        setThread(null);
        router.refresh();
        setTick((value) => value + 1);
      }
    });
  }

  function leaveWorkspace() {
    setSelected(null);
    setThread(null);
    setCompose(null);
    setListing(null);
    setSearch("");
    setQuery("");
    router.push(homeHref);
  }

  async function change(action: MailAction) {
    if (!selected) return;
    try {
      await mailRequest("/api/mail/thread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: selected.accountId, id: selected.id, action }),
      });
      if (action === "star" || action === "unstar") {
        const starred = action === "star";
        setListing((current) => current && { ...current, threads: current.threads.map((item) => (item.key === selected.key ? { ...item, starred } : item)) });
        setSelected((current) => current && { ...current, starred });
        return;
      }
      setSelected(null);
      setThread(null);
      setNotice({ archive: "Archived.", trash: "Moved to Trash.", restore: "Restored.", spam: "Marked as spam.", inbox: "Moved to Inbox.", unread: "Marked as unread.", read: "Marked as read." }[action] ?? "Updated.");
      setTick((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The email could not be updated.");
    }
  }

  function respond(message: MailMessage, mode: "reply" | "all" | "forward") {
    if (!selected) return;
    setFromId(selected.accountId);
    const me = selected.accountEmail.toLowerCase();
    if (mode === "forward") {
      setCompose({ ...blank, kind: "forward", sourceId: message.id, subject: /^fwd?:/i.test(message.subject) ? message.subject : `Fwd: ${message.subject}`, quote: message.text, kept: message.attachments });
      return;
    }
    const mine = mailAddress(message.from) === me;
    const primary = splitAddresses(mine ? message.to : message.replyTo || message.from).map(mailAddress);
    const others = mode === "all"
      ? [...new Set(splitAddresses(`${message.to},${message.cc}`).map(mailAddress))].filter((item) => item !== me && !primary.includes(item))
      : [];
    setCompose({
      ...blank,
      kind: "reply",
      sourceId: message.id,
      to: primary.join(", "),
      cc: others.join(", "),
      subject: /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`,
      quote: message.text,
    });
  }

  const current = thread && selected && thread.id === selected.id ? thread : null;
  const last = current ? [...current.messages].reverse().find((message) => !message.draft) ?? null : null;

  return (
    <div className="space-y-3">
      {confirmDialog}
      {notice ? (
        <p role="status" className={`${card} flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-[var(--text-primary)]`}>
          {notice}
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold text-[var(--text-muted)]">Dismiss</button>
        </p>
      ) : null}

      <div className={`${card} flex flex-wrap items-center justify-between gap-2 px-4 py-3`}>
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Unified inbox</p>
          <p className="text-xs text-[var(--text-muted)]">{connected.length} connected account{connected.length === 1 ? "" : "s"} · one workspace</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setAdding(true)} className="text-xs font-semibold text-[var(--accent)] hover:underline">Add account</button>
          <button type="button" onClick={leaveWorkspace} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <LogOut className="size-3.5" /> Logout
          </button>
        </div>
      </div>

      {connected.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {connected.map((account) => (
            <li key={account.id} className={`${card} flex items-center justify-between gap-2 px-3 py-2`}>
              <button type="button" onClick={() => { setAccountFilter(account.id); setLoading(true); }} className="min-w-0 text-left">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{account.email_address}</p>
                <p className="text-[11px] uppercase text-[var(--text-muted)]">{account.provider} · {account.status}</p>
              </button>
              <button type="button" disabled={pending} onClick={() => void disconnect(account)} className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-rose-600">Disconnect</button>
            </li>
          ))}
        </ul>
      ) : null}

      {expired.length ? (
        <p className="text-xs text-amber-700">Reconnect needed: {expired.map((item) => item.email_address).join(", ")}</p>
      ) : null}

      {adding || connected.length === 0 ? (
        <MailConnect
          setup={mailSetup}
          initialEmail=""
          googlePending={pending}
          onGoogle={connectGoogle}
          onConnected={() => {
            setAdding(false);
            setNotice("Email connected.");
            start(() => router.refresh());
            setTick((value) => value + 1);
          }}
          footer={connected.length ? <button type="button" onClick={() => setAdding(false)} className="mt-4 w-full text-xs font-semibold text-[var(--text-muted)]">Back to unified inbox</button> : null}
        />
      ) : (
        <div className={`${card} grid min-h-[36rem] grid-cols-[minmax(0,1fr)] overflow-hidden md:grid-cols-[12rem_minmax(0,1fr)] xl:grid-cols-[12rem_24rem_minmax(0,1fr)]`}>
          <nav aria-label="Mail folders" className="border-b border-[var(--border)] p-3 md:border-b-0 md:border-r">
            <button type="button" onClick={() => { setFromId(connected[0]?.id ?? null); setCompose(blank); }} className="mb-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-white">
              <PenSquare className="size-4" /> Compose
            </button>
            <label className="mb-3 block text-xs font-semibold text-[var(--text-secondary)]">
              Account
              <select value={accountFilter} onChange={(event) => { setAccountFilter(event.target.value); setSelected(null); setThread(null); setLoading(true); }} className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-sm">
                <option value="all">All accounts</option>
                {connected.map((account) => <option key={account.id} value={account.id}>{account.email_address}</option>)}
              </select>
            </label>
            <ul className="flex gap-1 overflow-x-auto md:flex-col">
              {FOLDERS.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => { setFolder(item.id); setSelected(null); setThread(null); setLoading(true); }} className={`flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm ${folder === item.id ? "bg-[var(--accent)]/10 font-semibold text-[var(--accent)]" : "text-[var(--text-secondary)]"}`}>
                    <item.icon className="size-4" /> {item.id === "inbox" && accountFilter === "all" ? "All Inbox" : item.id === "inbox" ? "Inbox" : item.label}
                    {item.id === "inbox" && listing?.unread ? <span className="ml-auto rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-bold text-white">{listing.unread}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <section className={`${selected ? "hidden xl:flex" : "flex"} min-w-0 flex-col xl:border-r xl:border-[var(--border)]`}>
            <form className="flex items-center gap-1 border-b border-[var(--border)] p-2" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); setLoading(true); }}>
              <label className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-[var(--text-muted)]" />
                <input aria-label="Search email" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search email" className="h-9 w-full rounded-lg bg-[var(--bg-elevated)] pl-8 pr-2 text-sm outline-none" />
              </label>
              <button type="button" aria-label="Refresh" className={tool} onClick={() => { setLoading(true); setTick((value) => value + 1); }}><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button>
            </form>
            {error ? <p role="alert" className="m-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700">{error}</p> : null}
            {listing?.errors.length ? (
              <ul className="m-2 space-y-1">
                {listing.errors.map((item) => (
                  <li key={item.accountId} className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{item.email}: {item.message}</li>
                ))}
              </ul>
            ) : null}
            <ul className="max-h-[70vh] flex-1 overflow-y-auto">
              {(listing?.threads ?? []).map((item) => (
                <li key={item.key} className={`border-b border-[var(--border)] px-3 py-2.5 ${selected?.key === item.key ? "bg-[var(--accent)]/10" : "hover:bg-[var(--bg-elevated)]"}`}>
                  <button type="button" onClick={() => { setSelected(item); setThread(null); setFromId(item.accountId); }} className="w-full text-left">
                    <span className="flex items-center gap-2">
                      <span className={`min-w-0 flex-1 truncate text-sm ${item.unread ? "font-bold" : "font-medium"}`}>
                        {folder === "sent" || folder === "drafts" ? `To: ${item.to ? mailName(splitAddresses(item.to)[0] ?? item.to) : "(no recipient)"}` : mailName(item.from)}
                      </span>
                      {item.hasAttachment ? <Paperclip className="size-3.5 text-[var(--text-muted)]" /> : null}
                      <span className="shrink-0 text-[11px] text-[var(--text-muted)]">{mailDate(item.date)}</span>
                    </span>
                    <span className="block truncate text-sm text-[var(--text-secondary)]">{item.subject}</span>
                    <span className="mt-1 inline-flex rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">{item.accountEmail}</span>
                    <span className="mt-1 block truncate text-xs text-[var(--text-muted)]">{item.snippet}</span>
                  </button>
                </li>
              ))}
              {!listing?.threads.length ? (
                <li className="px-4 py-16 text-center text-sm text-[var(--text-muted)]">{loading ? "Loading emails…" : query ? "No emails match your search." : "Nothing here yet."}</li>
              ) : null}
            </ul>
          </section>

          <section className={`${selected ? "flex" : "hidden xl:flex"} min-w-0 flex-col`}>
            {!selected ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-sm text-[var(--text-muted)]"><MailOpen className="size-8" /> Select an email to read it.</div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] p-2">
                  <button type="button" aria-label="Back" className={tool} onClick={() => { setSelected(null); setThread(null); }}><ArrowLeft className="size-4" /></button>
                  <span className="mr-auto truncate text-xs font-semibold text-[var(--accent)]">{selected.accountEmail}</span>
                  <button type="button" className={tool} onClick={() => void change(selected.starred ? "unstar" : "star")}><Star className={`size-4 ${selected.starred ? "fill-amber-400 text-amber-400" : ""}`} /></button>
                  <button type="button" className={tool} onClick={() => void change("unread")}><Mail className="size-4" /></button>
                  {folder === "trash" ? <button type="button" className={tool} onClick={() => void change("restore")}><Undo2 className="size-4" /></button> : (
                    <>
                      {folder === "inbox" ? <button type="button" className={tool} onClick={() => void change("archive")}><Archive className="size-4" /></button> : null}
                      <button type="button" className={tool} onClick={() => void change("trash")}><Trash2 className="size-4" /></button>
                    </>
                  )}
                </div>
                {!current ? (
                  <div className="flex flex-1 items-center justify-center p-8"><Loader2 className="size-5 animate-spin" /></div>
                ) : (
                  <div className="max-h-[75vh] space-y-3 overflow-y-auto p-4">
                    <h2 className="break-words text-lg font-bold">{current.subject}</h2>
                    {current.messages.map((message) => (
                      <article key={message.id} className="rounded-xl border border-[var(--border)] p-3">
                        <p className="text-sm font-semibold">{mailName(message.from)}</p>
                        <p className="text-xs text-[var(--text-muted)]">{mailAddress(message.from)} · {selected.accountEmail}</p>
                        <p className="mt-2 whitespace-pre-wrap text-sm">{message.text || message.snippet}</p>
                        {message.attachments.length ? (
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {message.attachments.map((file) => (
                              <li key={file.partId}>
                                <a href={`/api/mail/attachment?${new URLSearchParams({ account: selected.accountId, message: message.id, part: file.partId })}`} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs">
                                  <Paperclip className="size-3" /> {file.filename}
                                </a>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {message.draft && current.draftId ? (
                          <button type="button" onClick={() => { setFromId(selected.accountId); setCompose({ kind: "draft", draftId: current.draftId ?? undefined, sourceId: message.id, to: message.to, cc: message.cc, bcc: message.bcc, subject: message.subject, body: message.text, kept: message.attachments }); }} className="mt-2 text-xs font-semibold text-[var(--accent)]">Edit draft</button>
                        ) : null}
                      </article>
                    ))}
                    {last ? (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => respond(last, "reply")} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"><Reply className="size-4" /> Reply</button>
                        <button type="button" onClick={() => respond(last, "all")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold"><ReplyAll className="size-4" /> Reply all</button>
                        <button type="button" onClick={() => respond(last, "forward")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold"><Forward className="size-4" /> Forward</button>
                      </div>
                    ) : null}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {compose && fromAccount ? (
        <MailCompose
          accountId={fromAccount.id}
          from={fromAccount.email_address}
          fromAccounts={connected.map((item) => ({ id: item.id, email: item.email_address }))}
          onFromChange={setFromId}
          initial={compose}
          leads={leads}
          templates={templates}
          staffName={staffName}
          onClose={() => setCompose(null)}
          onDone={(message) => {
            setCompose(null);
            setNotice(message);
            setTick((value) => value + 1);
          }}
        />
      ) : null}
    </div>
  );
}
