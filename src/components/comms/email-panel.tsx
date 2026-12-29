"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Archive, ArrowLeft, ChevronLeft, ChevronRight, Eye, FileText, Forward, Inbox, Loader2, Mail, MailOpen, Paperclip,
  PenSquare, RefreshCw, Reply, ReplyAll, Search, Send, ShieldAlert, Star, Trash2, Undo2, Unplug,
} from "lucide-react";
import { disconnectMailAccountAction, getGmailConnectUrlAction } from "@/app/email-actions";
import { fileSize, mailDate, mailRequest, MailRequestError } from "@/components/comms/mail-client";
import { MailCompose, type ComposeDraft } from "@/components/comms/mail-compose";
import { useMailConfirm } from "@/components/comms/mail-confirm";
import { MailConnect } from "@/components/comms/mail-connect";
import type { CommEmailTemplate, CommLead, HubMailAccount } from "@/lib/comms/load-hub";
import { mailAddress, mailName, splitAddresses, type MailAction, type MailFolder, type MailMessage, type MailSetup, type MailThread, type MailThreadSummary } from "@/lib/email/types";

const FOLDERS: { id: MailFolder; label: string; icon: typeof Inbox }[] = [
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "starred", label: "Starred", icon: Star },
  { id: "sent", label: "Sent", icon: Send },
  { id: "drafts", label: "Drafts", icon: FileText },
  { id: "all", label: "All mail", icon: Mail },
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

type OpenThread = MailThread & { draftId: string | null };
type Listing = { threads: MailThreadSummary[]; nextPage: string | null; unread: number };

const blank: ComposeDraft = { kind: "new", to: "", cc: "", subject: "", body: "" };
const card = "rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]";
const tool = "inline-flex size-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50";

export function EmailPanel({
  leads,
  mailAccounts,
  templates,
  staffName,
  mailSetup,
  gmailFlash,
}: {
  leads: CommLead[];
  mailAccounts: HubMailAccount[];
  templates: CommEmailTemplate[];
  staffName: string;
  mailSetup: MailSetup;
  gmailFlash?: string | null;
}) {
  const router = useRouter();
  const [confirm, confirmDialog] = useMailConfirm();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(gmailFlash ? FLASH[gmailFlash] ?? "Gmail could not be connected. Try again." : null);
  const usable = (item: HubMailAccount) =>
    (item.provider === "imap" && mailSetup.companyConfigured) || (item.provider === "gmail" && mailSetup.gmailConfigured);
  const connected = mailAccounts.filter((item) => item.status === "connected" && usable(item));
  const expired = mailAccounts.find((item) => item.status === "error" && item.provider === "imap");
  const [chosen, setChosen] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ email: string } | null>(null);
  const [version, setVersion] = useState(0);
  const account = connected.find((item) => item.id === chosen) ?? connected[0] ?? null;

  if (mailSetup.blocked) {
    return <p className={`${card} px-6 py-12 text-center text-sm text-[var(--text-secondary)]`}>Email is private and cannot be opened during impersonation.</p>;
  }

  function connect() {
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
      message: <><span className="font-semibold text-[var(--text-primary)]">{target.email_address}</span> will be removed from the portal. Your emails stay safe in your mailbox.</>,
      confirmLabel: "Disconnect",
      icon: Unplug,
      danger: true,
    });
    if (!ok) return;
    start(async () => {
      const result = await disconnectMailAccountAction(target.id);
      setNotice(result.message);
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {confirmDialog}
      {notice ? (
        <p role="status" className={`${card} flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-[var(--text-primary)]`}>
          {notice}
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold text-[var(--text-muted)]">Dismiss</button>
        </p>
      ) : null}
      {chosen && !adding && pending && !connected.some((item) => item.id === chosen) ? (
        <div className={`${card} flex justify-center py-16`}><Loader2 className="size-5 animate-spin text-[var(--accent)]" /></div>
      ) : account && !adding ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {connected.length > 1 ? (
              <select aria-label="Mailbox" value={account.id} onChange={(event) => setChosen(event.target.value)} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm text-[var(--text-primary)]">
                {connected.map((item) => <option key={item.id} value={item.id}>{item.email_address}</option>)}
              </select>
            ) : (
              <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"><span className="size-2 rounded-full bg-emerald-500" />{account.email_address}</p>
            )}
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => setAdding({ email: "" })} className="text-xs font-semibold text-[var(--accent)] hover:underline">Add another mailbox</button>
              <button type="button" disabled={pending} onClick={() => void disconnect(account)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-rose-600"><Unplug className="size-3.5" /> Disconnect</button>
            </div>
          </div>
          {mailSetup.adminVisible && account.provider === "imap" ? (
            <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]"><Eye className="size-3.5 shrink-0" /> Admins can view this company mailbox. They can&apos;t send or delete emails from it.</p>
          ) : null}
          <Mailbox
            key={`${account.id}-${version}`}
            account={account}
            leads={leads}
            templates={templates}
            staffName={staffName}
            onReconnect={account.provider === "imap" ? () => setAdding({ email: account.email_address }) : connect}
          />
        </>
      ) : (
        <MailConnect
          setup={adding ? { ...mailSetup, suggestedEmail: "" } : mailSetup}
          initialEmail={adding?.email ?? expired?.email_address ?? ""}
          googlePending={pending}
          onGoogle={connect}
          onConnected={(id) => {
            setChosen(id);
            setAdding(null);
            setVersion((value) => value + 1);
            setNotice("Email connected.");
            start(() => router.refresh());
          }}
          footer={adding && account ? (
            <button type="button" onClick={() => setAdding(null)} className="mt-4 w-full text-xs font-semibold text-[var(--text-muted)]">Back to mailbox</button>
          ) : expired ? (
            <p className="mt-4 text-center text-xs text-amber-700 dark:text-amber-300">Enter your email password again to reconnect {expired.email_address}.</p>
          ) : null}
        />
      )}
    </div>
  );
}

export function ReadOnlyMailbox({ id, email, name }: { id: string; email: string; name: string }) {
  return <Mailbox account={{ id, email_address: email, provider: "imap", status: "connected" }} leads={[]} templates={[]} staffName={name} onReconnect={() => undefined} readOnly />;
}

function Mailbox({
  account,
  leads,
  templates,
  staffName,
  onReconnect,
  readOnly = false,
}: {
  readOnly?: boolean;
  account: HubMailAccount;
  leads: CommLead[];
  templates: CommEmailTemplate[];
  staffName: string;
  onReconnect: () => void;
}) {
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; reconnect: boolean } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [thread, setThread] = useState<OpenThread | null>(null);
  const [compose, setCompose] = useState<ComposeDraft | null>(null);
  const [tick, setTick] = useState(0);
  const page = pages[pages.length - 1] ?? "";

  const fail = useCallback((cause: unknown) => {
    if (cause instanceof DOMException && cause.name === "AbortError") return;
    setError({ message: cause instanceof Error ? cause.message : "Email could not be loaded.", reconnect: cause instanceof MailRequestError && cause.reconnect });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ account: account.id, folder, q: query, page });
    mailRequest<Listing>(`/api/mail/threads?${params}`, { signal: controller.signal })
      .then((data) => {
        setListing(data);
        setError(null);
        setLoading(false);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        fail(cause);
        setLoading(false);
      });
    return () => controller.abort();
  }, [account.id, folder, query, page, tick, fail]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((value) => value + 1);
    }, account.provider === "imap" ? 120_000 : 60_000);
    return () => window.clearInterval(timer);
  }, [account.provider]);

  const act = useCallback(async (id: string, action: MailAction) => {
    await mailRequest("/api/mail/thread", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account: account.id, id, action }) });
  }, [account.id]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    mailRequest<OpenThread>(`/api/mail/thread?account=${account.id}&id=${selected}`, { signal: controller.signal })
      .then((data) => {
        setThread(data);
        if (!readOnly && data.messages.some((message) => message.unread)) {
          setListing((current) => current && {
            ...current,
            unread: Math.max(0, current.unread - 1),
            threads: current.threads.map((item) => (item.id === data.id ? { ...item, unread: false } : item)),
          });
          void act(data.id, "read").catch(() => undefined);
        }
      })
      .catch(fail);
    return () => controller.abort();
  }, [account.id, selected, act, fail, readOnly]);

  function refresh() {
    setLoading(true);
    setTick((value) => value + 1);
  }

  function go(next: MailFolder) {
    setFolder(next);
    setPages([]);
    setSelected(null);
    setThread(null);
    setListing((current) => (current ? { ...current, threads: [], nextPage: null } : current));
    refresh();
  }

  function open(id: string) {
    if (id === selected) return;
    setStatus(null);
    setError(null);
    setThread(null);
    setSelected(id);
  }

  async function change(id: string, action: MailAction) {
    try {
      await act(id, action);
      if (action === "star" || action === "unstar") {
        const starred = action === "star";
        setListing((current) => current && { ...current, threads: current.threads.map((item) => (item.id === id ? { ...item, starred } : item)) });
        setThread((current) => (current?.id === id ? { ...current, messages: current.messages.map((message) => ({ ...message, starred })) } : current));
        return;
      }
      setSelected(null);
      setThread(null);
      setStatus({ archive: "Archived.", trash: "Moved to Trash.", restore: "Restored.", spam: "Marked as spam.", inbox: "Moved to Inbox.", unread: "Marked as unread.", read: "Marked as read." }[action]);
      refresh();
    } catch (cause) {
      fail(cause);
    }
  }

  function respond(message: MailMessage, mode: "reply" | "all" | "forward") {
    const me = account.email_address.toLowerCase();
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

  function editDraft(message: MailMessage, draftId: string) {
    setCompose({
      kind: "draft",
      draftId,
      sourceId: message.id,
      to: splitAddresses(message.to).map(mailAddress).join(", "),
      cc: splitAddresses(message.cc).map(mailAddress).join(", "),
      bcc: splitAddresses(message.bcc).map(mailAddress).join(", "),
      subject: message.subject === "(no subject)" ? "" : message.subject,
      body: message.text,
      kept: message.attachments,
    });
  }

  const threads = listing?.threads ?? [];
  const current = thread && thread.id === selected ? thread : null;
  const last = current ? [...current.messages].reverse().find((message) => !message.draft) ?? null : null;
  const starred = account.provider === "imap"
    ? Boolean(current?.messages.find((message) => message.id === current.id)?.starred)
    : current?.messages.some((message) => message.starred) ?? false;

  return (
    <div className={`${card} grid min-h-[36rem] grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] overflow-hidden md:grid-rows-1 md:grid-cols-[11rem_minmax(0,1fr)] xl:grid-cols-[11rem_22rem_minmax(0,1fr)]`}>
      <nav aria-label="Mail folders" className="min-w-0 border-b border-[var(--border)] p-3 md:border-b-0 md:border-r">
        {readOnly ? null : <button type="button" onClick={() => setCompose(blank)} className="mb-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-white"><PenSquare className="size-4" /> Compose</button>}
        <ul className="flex gap-1 overflow-x-auto [scrollbar-width:none] md:flex-col">
          {FOLDERS.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => go(item.id)} aria-current={folder === item.id ? "page" : undefined} className={`flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm ${folder === item.id ? "bg-[var(--accent)]/10 font-semibold text-[var(--accent)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"}`}>
                <item.icon className="size-4" /> {item.label}
                {item.id === "inbox" && listing?.unread ? <span className="ml-auto rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-bold text-white">{listing.unread}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label="Emails" className={`${selected ? "hidden xl:flex" : "flex"} min-w-0 flex-col xl:border-r xl:border-[var(--border)]`}>
        <form
          className="flex items-center gap-1 border-b border-[var(--border)] p-2"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search.trim());
            setPages([]);
            refresh();
          }}
        >
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-[var(--text-muted)]" />
            <input aria-label="Search email" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search email" className="h-9 w-full rounded-lg bg-[var(--bg-elevated)] pl-8 pr-2 text-sm text-[var(--text-primary)] outline-none" />
          </label>
          <button type="button" aria-label="Refresh" title="Refresh" className={tool} onClick={refresh}><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button>
        </form>
        {error ? (
          <div role="alert" className="m-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error.message}
            {error.reconnect && !readOnly ? <button type="button" onClick={onReconnect} className="ml-2 font-bold underline">Reconnect</button> : null}
          </div>
        ) : null}
        {status ? <p role="status" className="px-3 pt-2 text-xs font-medium text-emerald-600">{status}</p> : null}
        <ul className="max-h-[70vh] flex-1 overflow-y-auto">
          {threads.map((item) => (
            <li key={item.id} className={`flex items-start gap-1 border-b border-[var(--border)] px-2 py-2.5 ${selected === item.id ? "bg-[var(--accent)]/10" : "hover:bg-[var(--bg-elevated)]"}`}>
              {readOnly ? (
                <span className="mt-0.5 p-1">{item.starred ? <Star aria-label="Starred" className="size-4 fill-amber-400 text-amber-400" /> : <span className={`m-1 block size-2 rounded-full ${item.unread ? "bg-[var(--accent)]" : ""}`} />}</span>
              ) : (
                <button type="button" aria-label={item.starred ? "Unstar" : "Star"} onClick={() => void change(item.id, item.starred ? "unstar" : "star")} className="mt-0.5 p-1">
                  <Star className={`size-4 ${item.starred ? "fill-amber-400 text-amber-400" : "text-[var(--text-muted)]"}`} />
                </button>
              )}
              <button type="button" onClick={() => open(item.id)} className="min-w-0 flex-1 text-left">
                <span className="flex items-center gap-2">
                  <span className={`min-w-0 flex-1 truncate text-sm text-[var(--text-primary)] ${item.unread ? "font-bold" : "font-medium"}`}>
                    {folder === "sent" || folder === "drafts" ? `To: ${item.to ? mailName(splitAddresses(item.to)[0] ?? item.to) : "(no recipient)"}` : mailName(item.from)}
                    {item.count > 1 ? <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">{item.count}</span> : null}
                  </span>
                  {item.hasAttachment ? <Paperclip className="size-3.5 text-[var(--text-muted)]" /> : null}
                  <span className={`shrink-0 text-[11px] ${item.unread ? "font-bold text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>{mailDate(item.date)}</span>
                </span>
                <span className={`block truncate text-sm ${item.unread ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}>{item.subject}</span>
                <span className="block truncate text-xs text-[var(--text-muted)]">{item.snippet}</span>
              </button>
            </li>
          ))}
          {!threads.length && !error ? (
            <li className="px-4 py-16 text-center text-sm text-[var(--text-muted)]">{loading ? "Loading emails…" : query ? "No emails match your search." : "Nothing here yet."}</li>
          ) : null}
        </ul>
        {pages.length || listing?.nextPage ? (
          <div className="flex items-center justify-between border-t border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
            <span>Page {pages.length + 1}</span>
            <span className="flex">
              <button type="button" aria-label="Newer emails" className={tool} disabled={!pages.length} onClick={() => { setPages(pages.slice(0, -1)); setLoading(true); }}><ChevronLeft className="size-4" /></button>
              <button type="button" aria-label="Older emails" className={tool} disabled={!listing?.nextPage} onClick={() => { if (listing?.nextPage) { setPages([...pages, listing.nextPage]); setLoading(true); } }}><ChevronRight className="size-4" /></button>
            </span>
          </div>
        ) : null}
      </section>

      <section aria-label="Conversation" className={`${selected ? "flex" : "hidden xl:flex"} min-w-0 flex-col`}>
        {!selected ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-sm text-[var(--text-muted)]"><MailOpen className="size-8" /> Select an email to read it.</div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] p-2">
              <button type="button" aria-label="Back" title="Back" className={tool} onClick={() => { setSelected(null); setThread(null); }}><ArrowLeft className="size-4" /></button>
              {readOnly ? <span className="text-xs font-medium text-[var(--text-muted)]">Viewing {staffName}&apos;s email. Opening it won&apos;t mark it as read.</span> : null}
              {current && !readOnly ? (
                <>
                  <button type="button" aria-label={starred ? "Unstar" : "Star"} title={starred ? "Unstar" : "Star"} className={tool} onClick={() => void change(current.id, starred ? "unstar" : "star")}><Star className={`size-4 ${starred ? "fill-amber-400 text-amber-400" : ""}`} /></button>
                  <button type="button" aria-label="Mark as unread" title="Mark as unread" className={tool} onClick={() => void change(current.id, "unread")}><Mail className="size-4" /></button>
                  {folder === "trash" ? (
                    <button type="button" aria-label="Restore" title="Restore" className={tool} onClick={() => void change(current.id, "restore")}><Undo2 className="size-4" /></button>
                  ) : (
                    <>
                      {folder === "inbox" ? <button type="button" aria-label="Archive" title="Archive" className={tool} onClick={() => void change(current.id, "archive")}><Archive className="size-4" /></button> : null}
                      {folder === "spam" ? <button type="button" aria-label="Not spam" title="Not spam" className={tool} onClick={() => void change(current.id, "inbox")}><Inbox className="size-4" /></button> : <button type="button" aria-label="Mark as spam" title="Mark as spam" className={tool} onClick={() => void change(current.id, "spam")}><ShieldAlert className="size-4" /></button>}
                      <button type="button" aria-label="Move to Trash" title="Move to Trash" className={tool} onClick={() => void change(current.id, "trash")}><Trash2 className="size-4" /></button>
                    </>
                  )}
                </>
              ) : null}
            </div>
            {!current ? (
              <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--text-muted)]">{error ? "This email could not be opened." : <Loader2 className="size-5 animate-spin" />}</div>
            ) : (
              <div className="max-h-[75vh] space-y-3 overflow-y-auto p-4">
                <h2 className="break-words text-lg font-bold text-[var(--text-primary)]">{current.subject}</h2>
                {current.messages.map((message, index) => (
                  <MessageView
                    key={message.id}
                    accountId={account.id}
                    message={message}
                    expanded={index === current.messages.length - 1 || message.unread || message.id === current.id}
                    onEdit={!readOnly && message.draft && current.draftId && current.messages.find((item) => item.draft)?.id === message.id ? () => editDraft(message, current.draftId!) : undefined}
                  />
                ))}
                {last && !readOnly ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => respond(last, "reply")} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"><Reply className="size-4" /> Reply</button>
                    <button type="button" onClick={() => respond(last, "all")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-primary)]"><ReplyAll className="size-4" /> Reply all</button>
                    <button type="button" onClick={() => respond(last, "forward")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-primary)]"><Forward className="size-4" /> Forward</button>
                  </div>
                ) : null}
              </div>
            )}
          </>
        )}
      </section>

      {compose && !readOnly ? (
        <MailCompose
          accountId={account.id}
          from={account.email_address}
          initial={compose}
          leads={leads}
          templates={templates}
          staffName={staffName}
          onClose={() => setCompose(null)}
          onDone={(message, threadId) => {
            setCompose(null);
            setStatus(message);
            refresh();
            if (threadId && threadId === selected) {
              mailRequest<OpenThread>(`/api/mail/thread?account=${account.id}&id=${threadId}`).then(setThread).catch(fail);
            } else {
              setSelected(null);
              setThread(null);
            }
          }}
        />
      ) : null}
    </div>
  );
}

function MessageView({ accountId, message, expanded, onEdit }: { accountId: string; message: MailMessage; expanded: boolean; onEdit?: () => void }) {
  const [open, setOpen] = useState(expanded);
  const name = mailName(message.from);
  return (
    <article className="rounded-xl border border-[var(--border)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 p-3 text-left">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-sm font-bold uppercase text-[var(--accent)]">{name.slice(0, 1)}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="truncate text-sm font-semibold text-[var(--text-primary)]">{name}{message.draft ? <span className="ml-2 text-xs text-rose-600">Draft</span> : null}</span>
            <span className="text-[11px] text-[var(--text-muted)]">{mailDate(message.date, true)}</span>
          </span>
          <span className={`block text-xs text-[var(--text-muted)] ${open ? "break-words" : "truncate"}`}>{open ? `${mailAddress(message.from)} to ${message.to || "(no recipient)"}${message.cc ? `, cc ${message.cc}` : ""}` : message.snippet}</span>
        </span>
      </button>
      {open ? (
        <div className="border-t border-[var(--border)] p-3">
          {message.html ? <HtmlBody html={message.html} /> : <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[var(--text-primary)]">{message.text || message.snippet}</p>}
          {message.attachments.length ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {message.attachments.map((file) => (
                <li key={file.partId}>
                  <a href={`/api/mail/attachment?${new URLSearchParams({ account: accountId, message: message.id, part: file.partId })}`} className="inline-flex max-w-xs items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--accent)]">
                    <Paperclip className="size-3.5 shrink-0" /><span className="truncate">{file.filename}</span><span className="shrink-0 text-[var(--text-muted)]">{fileSize(file.size)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          {onEdit ? <button type="button" onClick={onEdit} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"><PenSquare className="size-4" /> Edit draft</button> : null}
        </div>
      ) : null}
    </article>
  );
}

function HtmlBody({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [images, setImages] = useState(false);
  const [height, setHeight] = useState(200);
  const remote = /<img[^>]+src=["']?https?:/i.test(html);
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${images ? " https: http:" : ""}; font-src data:`;
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>body{display:flow-root;margin:0;padding:8px;font:14px/1.5 Arial,sans-serif;color:#111;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}</style></head><body>${html.replace(/<(meta|base|link)\b[^>]*>/gi, "")}</body></html>`;
  return (
    <div>
      {remote && !images ? <button type="button" onClick={() => setImages(true)} className="mb-2 text-xs font-semibold text-[var(--accent)]">Show images</button> : null}
      <iframe
        ref={frame}
        title="Email content"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={doc}
        style={{ height }}
        className="w-full rounded-lg bg-white"
        onLoad={() => {
          const body = frame.current?.contentDocument?.body;
          if (!body) return;
          const horizontal = body.scrollWidth > body.clientWidth ? 20 : 0;
          setHeight(Math.min(Math.max(Math.ceil(body.getBoundingClientRect().height) + 8 + horizontal, 60), 20000));
        }}
      />
    </div>
  );
}
