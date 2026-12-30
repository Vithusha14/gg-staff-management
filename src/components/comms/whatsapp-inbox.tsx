"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CheckCheck, LoaderCircle, Paperclip, RefreshCw, Search, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  WhatsAppAccountPublic,
  WhatsAppConversation,
  WhatsAppInboxSetup,
  WhatsAppMessage,
  WhatsAppSyncJob,
} from "@/lib/whatsapp/types";

type InboxPayload = {
  setup: WhatsAppInboxSetup;
  accounts: WhatsAppAccountPublic[];
  sync: Array<WhatsAppSyncJob & { account_id: string }>;
  conversations: WhatsAppConversation[];
  role: string;
  currentUserId: string;
};

type ThreadPayload = {
  conversation: WhatsAppConversation;
  account: { display_phone_number?: string | null; verified_name?: string | null } | null;
  messages: WhatsAppMessage[];
};

declare global {
  interface Window {
    FB?: {
      init: (options: Record<string, unknown>) => void;
      login: (callback: (response: { authResponse?: { code?: string } }) => void, options: Record<string, unknown>) => void;
    };
    fbAsyncInit?: () => void;
  }
}

async function inboxRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error || "WhatsApp inbox request failed.");
  return data as T;
}

function statusLabel(message: WhatsAppMessage) {
  if (message.direction === "inbound") return "";
  if (message.status === "read") return "Read";
  if (message.status === "delivered") return "Delivered";
  if (message.status === "sent") return "Sent";
  if (message.status === "failed") return "Failed";
  if (message.status === "sending") return "Sending";
  return message.status;
}

export function WhatsAppInbox() {
  const [data, setData] = useState<InboxPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [staffFilter, setStaffFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadPayload | null>(null);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchInbox = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (staffFilter) params.set("staff", staffFilter);
    return inboxRequest<InboxPayload>(`/api/whatsapp/inbox?${params}`);
  }, [query, staffFilter]);

  const fetchThread = useCallback(async (id: string) => {
    return inboxRequest<ThreadPayload>(`/api/whatsapp/thread?id=${id}`);
  }, []);

  const refreshInbox = useCallback(async () => {
    const payload = await fetchInbox();
    setData(payload);
    setError(null);
    return payload;
  }, [fetchInbox]);

  useEffect(() => {
    let cancelled = false;
    fetchInbox()
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setError(null);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "WhatsApp inbox could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, [fetchInbox]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    fetchThread(selectedId)
      .then((payload) => {
        if (!cancelled) setThread(payload);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Conversation could not be opened.");
      });
    return () => {
      cancelled = true;
    };
  }, [fetchThread, selectedId]);

  useEffect(() => {
    const supabase = createClient();
    const pull = () => {
      fetchInbox()
        .then((payload) => setData(payload))
        .catch(() => undefined);
      if (selectedId) {
        fetchThread(selectedId)
          .then((payload) => setThread(payload))
          .catch(() => undefined);
      }
    };
    const channel = supabase
      .channel("whatsapp-inbox")
      .on("postgres_changes", { event: "*", schema: "public", table: "comm_whatsapp_conversations" }, pull)
      .on("postgres_changes", { event: "*", schema: "public", table: "comm_whatsapp_messages" }, pull)
      .subscribe();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") pull();
    }, 30_000);
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [fetchInbox, fetchThread, selectedId]);

  const ownAccount = data?.accounts.find((account) => account.staff_id === data.currentUserId) ?? null;
  const staffOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const account of data?.accounts ?? []) map.set(account.staff_id, account.staff_name || account.display_phone_number || "Staff");
    return [...map.entries()];
  }, [data?.accounts]);

  const launchSignup = async () => {
    if (!data?.setup.signupReady) {
      setNotice("Add the Meta app settings first. See docs/whatsapp-inbox.md.");
      return;
    }
    setConnecting(true);
    setNotice(null);
    try {
      await loadFacebookSdk(data.setup.appId, data.setup.graphVersion);
      const session = await waitForEmbeddedSignup(data.setup.configId);
      if (!session.code || !session.wabaId) throw new Error(session.error || "WhatsApp signup was cancelled.");
      await inboxRequest("/api/whatsapp/onboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(session),
      });
      setNotice("WhatsApp number connected. History sync starts only if the staff member shares chats in the WhatsApp Business app.");
      await refreshInbox();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "WhatsApp signup failed.");
    } finally {
      setConnecting(false);
    }
  };

  const connectTestNumber = async () => {
    setConnecting(true);
    try {
      await inboxRequest("/api/whatsapp/test-number", { method: "POST" });
      setNotice("Meta test number connected to your staff account.");
      await refreshInbox();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "The test number could not be connected.");
    } finally {
      setConnecting(false);
    }
  };

  const retrySync = async (accountId: string) => {
    try {
      await inboxRequest("/api/whatsapp/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      setNotice("History and contact sync requested. Keep the WhatsApp Business app open.");
      await refreshInbox();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Sync could not be requested.");
    }
  };

  const send = async () => {
    if (!selectedId || sending) return;
    setSending(true);
    setNotice(null);
    try {
      if (file) {
        const form = new FormData();
        form.set("conversationId", selectedId);
        form.set("text", draft);
        form.set("file", file);
        await inboxRequest("/api/whatsapp/send", { method: "POST", body: form });
      } else {
        await inboxRequest("/api/whatsapp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId: selectedId, text: draft }),
        });
      }
      setDraft("");
      setFile(null);
      const [nextThread] = await Promise.all([fetchThread(selectedId), refreshInbox()]);
      setThread(nextThread);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "The reply could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const setup = data?.setup;

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">WhatsApp Business inbox</h2>
            <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">
              Each staff member keeps their WhatsApp Business number and app. Incoming chats can appear here after official Meta onboarding.
            </p>
          </div>
          <button type="button" onClick={() => void refreshInbox().catch((cause) => setError(cause instanceof Error ? cause.message : "WhatsApp inbox could not be loaded."))} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold">
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        </div>
        {setup && !setup.sqlReady ? (
          <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
            Run supabase/migrations/20261230160000_whatsapp_business_inbox.sql in the Supabase SQL editor, then refresh.
          </p>
        ) : null}
        {setup?.sqlReady && setup.gaps.length > 0 ? (
          <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950">
            Meta setup is incomplete: {setup.gaps.join(", ")}. No payment card is required for this portal setup. Incoming sync can be tested after a Meta test number or Embedded Signup is connected.
          </p>
        ) : null}
        {setup ? (
          <p className="mt-3 text-xs text-[var(--text-muted)]">{setup.billingNote}</p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {!ownAccount ? (
            <button type="button" disabled={connecting} onClick={() => void launchSignup()} className="inline-flex h-9 items-center rounded-xl bg-sky-700 px-3 text-xs font-semibold text-white disabled:opacity-50">
              {connecting ? "Connecting…" : "Connect my WhatsApp Business number"}
            </button>
          ) : (
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Connected: {ownAccount.display_phone_number || ownAccount.verified_name || ownAccount.phone_number_id} · {ownAccount.status}
            </p>
          )}
          {setup?.testNumberReady ? (
            <button type="button" disabled={connecting} onClick={() => void connectTestNumber()} className="inline-flex h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-semibold">
              Connect Meta test number
            </button>
          ) : null}
        </div>
        {data?.accounts.map((account) => (
          <div key={account.id} className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">
              {data.role === "admin" ? `${account.staff_name || "Staff"} · ` : ""}
              {account.display_phone_number || account.phone_number_id}
            </p>
            {account.last_error ? <p className="mt-1 text-amber-800">{account.last_error}</p> : null}
            {(data.sync.filter((job) => job.account_id === account.id)).map((job) => (
              <p key={`${job.account_id}-${job.sync_type}`} className="mt-1">
                {job.sync_type} sync: {job.status}{job.progress ? ` · ${job.progress}%` : ""}{job.last_error ? ` · ${job.last_error}` : ""}
              </p>
            ))}
            {account.onboarding_type === "coexistence" ? (
              <button type="button" onClick={() => void retrySync(account.id)} className="mt-2 text-xs font-semibold text-sky-700">
                Request history/contact sync
              </button>
            ) : null}
          </div>
        ))}
        {notice ? <p className="mt-3 text-xs font-medium text-[var(--text-secondary)]">{notice}</p> : null}
        {error ? <p className="mt-3 text-xs font-medium text-red-700">{error}</p> : null}
      </section>

      <section className="grid min-h-[32rem] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm lg:grid-cols-[20rem_1fr]">
        <aside className="border-b border-[var(--border)] lg:border-b-0 lg:border-r">
          <div className="space-y-2 border-b border-[var(--border)] p-3">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-[var(--text-muted)]" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone, or staff" className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm" />
            </label>
            {data?.role === "admin" ? (
              <select value={staffFilter} onChange={(event) => setStaffFilter(event.target.value)} className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm">
                <option value="">All staff numbers</option>
                {staffOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            ) : null}
          </div>
          <ul className="max-h-[28rem] overflow-y-auto">
            {(data?.conversations ?? []).length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">No WhatsApp conversations yet.</li>
            ) : (
              data?.conversations.map((conversation) => (
                <li key={conversation.id}>
                  <button type="button" onClick={() => setSelectedId(conversation.id)} className={`w-full border-b border-[var(--border)] px-4 py-3 text-left ${selectedId === conversation.id ? "bg-sky-50" : "hover:bg-[var(--bg-surface)]"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{conversation.customer_name || conversation.customer_phone || "WhatsApp customer"}</p>
                      {conversation.unread_count > 0 ? <span className="rounded-full bg-sky-700 px-2 py-0.5 text-[10px] font-bold text-white">{conversation.unread_count}</span> : null}
                    </div>
                    <p className="truncate text-xs text-[var(--text-muted)]">{conversation.customer_phone || conversation.customer_key}</p>
                    {data.role === "admin" ? <p className="truncate text-[11px] text-sky-800">{conversation.staff_name} · {conversation.display_phone_number}</p> : null}
                    <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">{conversation.last_message_preview || "No messages yet"}</p>
                  </button>
                </li>
              ))
            )}
          </ul>
        </aside>
        <div className="flex min-h-[28rem] flex-col">
          {!selectedId || !thread || thread.conversation.id !== selectedId ? (
            <p className="m-auto px-6 text-center text-sm text-[var(--text-muted)]">Select a conversation to read and reply.</p>
          ) : (
            <>
              <header className="border-b border-[var(--border)] px-4 py-3">
                <p className="font-semibold text-[var(--text-primary)]">{thread.conversation.customer_name || thread.conversation.customer_phone}</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Replying from {thread.account?.display_phone_number || "the connected staff number"}
                  {data?.role === "admin" ? " · admin reply uses this staff number only" : ""}
                </p>
              </header>
              <div className="flex-1 space-y-2 overflow-y-auto bg-[var(--bg-surface)] p-4">
                {thread.messages.map((message) => (
                  <div key={message.id} className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${message.direction === "outbound" ? "ml-auto bg-sky-700 text-white" : "bg-white text-[var(--text-primary)] shadow-sm"}`}>
                    {message.body_text || message.media_caption ? <p>{message.body_text || message.media_caption}</p> : null}
                    {message.media_status === "stored" ? (
                      <a href={`/api/whatsapp/media?id=${message.id}`} target="_blank" rel="noreferrer" className="mt-1 block text-xs underline">
                        {message.media_filename || message.message_type}
                      </a>
                    ) : message.media_status === "unavailable" ? (
                      <p className="mt-1 text-xs opacity-80">Media from this earlier chat is not available from Meta.</p>
                    ) : null}
                    <p className={`mt-1 flex items-center gap-1 text-[10px] ${message.direction === "outbound" ? "text-sky-100" : "text-[var(--text-muted)]"}`}>
                      {new Date(message.wa_timestamp).toLocaleString()}
                      {message.direction === "outbound" ? (
                        message.status === "read" ? <CheckCheck className="size-3" /> : <Check className="size-3" />
                      ) : null}
                      {statusLabel(message)}
                      {message.source === "mobile_app" ? " · WhatsApp app" : ""}
                    </p>
                    {message.error_message ? <p className="mt-1 text-[11px] text-amber-200">{message.error_message}</p> : null}
                  </div>
                ))}
              </div>
              <form
                className="flex items-end gap-2 border-t border-[var(--border)] p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <label className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--border)]">
                  <Paperclip className="size-4" />
                  <input type="file" className="hidden" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                </label>
                <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} placeholder="Reply from this WhatsApp number" className="min-h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />
                <button type="submit" disabled={sending || (!draft.trim() && !file)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-sky-700 px-3 text-xs font-semibold text-white disabled:opacity-50">
                  {sending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send
                </button>
              </form>
              {file ? <p className="px-3 pb-3 text-xs text-[var(--text-muted)]">Attachment: {file.name}</p> : null}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function loadFacebookSdk(appId: string, version: string) {
  return new Promise<void>((resolve, reject) => {
    if (window.FB) {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve();
      return;
    }
    window.fbAsyncInit = () => {
      window.FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve();
    };
    const existing = document.getElementById("facebook-jssdk");
    if (existing) {
      const started = Date.now();
      const timer = window.setInterval(() => {
        if (window.FB) {
          window.clearInterval(timer);
          window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
          resolve();
        } else if (Date.now() - started > 8000) {
          window.clearInterval(timer);
          reject(new Error("Facebook SDK could not be loaded."));
        }
      }, 100);
      return;
    }
    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.onerror = () => reject(new Error("Facebook SDK could not be loaded."));
    document.body.appendChild(script);
  });
}

function waitForEmbeddedSignup(configId: string) {
  return new Promise<{
    code?: string;
    wabaId?: string;
    phoneNumberId?: string;
    businessId?: string;
    event?: string;
    error?: string;
  }>((resolve) => {
    let session: { wabaId?: string; phoneNumberId?: string; businessId?: string; event?: string; error?: string } = {};
    const onMessage = (event: MessageEvent) => {
      if (!String(event.origin).endsWith("facebook.com")) return;
      try {
        const payload = JSON.parse(String(event.data)) as {
          type?: string;
          event?: string;
          data?: { waba_id?: string; phone_number_id?: string; business_id?: string; error_message?: string };
        };
        if (payload.type !== "WA_EMBEDDED_SIGNUP") return;
        session = {
          wabaId: payload.data?.waba_id,
          phoneNumberId: payload.data?.phone_number_id,
          businessId: payload.data?.business_id,
          event: payload.event,
          error: payload.data?.error_message,
        };
      } catch {
        // Ignore non-JSON SDK messages.
      }
    };
    window.addEventListener("message", onMessage);
    window.FB?.login(
      (response) => {
        window.removeEventListener("message", onMessage);
        resolve({ ...session, code: response.authResponse?.code });
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: {
          setup: {},
          featureType: "whatsapp_business_app_onboarding",
          sessionInfoVersion: "3",
        },
      },
    );
  });
}
