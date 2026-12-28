"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type MeetingEvent = "muted" | "unmuted" | "camera_on" | "camera_off" | "screen_on" | "screen_off" | "reconnected";

export type MeetingMessage = { id: string; senderId: string | null; body: string; createdAt: string };

export type MeetingChatSummary = { id: string; channelId: string; title: string; status: string; createdAt: string; messages: number };

type ChatData = {
  id: string;
  title: string;
  agenda: string | null;
  status: string;
  organiserId: string;
  createdAt: string;
  canPost: boolean;
  messages: MeetingMessage[];
};

export function logMeetingEvent(callId: string, event: MeetingEvent) {
  void createClient().rpc("chat_add_meeting_event", { target: callId, event_kind: event }).then(() => undefined);
}

export function MeetingChat({
  callId,
  meId,
  names,
  open = true,
  compact = false,
  onUnread,
  onClose,
}: {
  callId: string;
  meId: string;
  names: Record<string, string>;
  open?: boolean;
  compact?: boolean;
  onUnread?: (count: number) => void;
  onClose?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [data, setData] = useState<ChatData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0);
  const [agendaDraft, setAgendaDraft] = useState<string | null>(null);
  const seen = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const unreadRef = useRef(onUnread);
  useEffect(() => {
    unreadRef.current = onUnread;
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data: result, error: rpcError } = await supabase.rpc("chat_meeting_chat", { target: callId });
      if (cancelled) return;
      if (rpcError || !result) {
        setError(/chat_meeting_chat|schema cache/i.test(rpcError?.message ?? "") ? "Meeting chat needs the latest database update." : rpcError?.message ?? "Meeting chat could not be loaded.");
        return;
      }
      setError(null);
      const next = result as ChatData;
      setData((current) => (current && current.messages.length === next.messages.length && current.status === next.status && current.title === next.title && current.agenda === next.agenda ? current : next));
    }
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [callId, supabase, version]);

  const count = data?.messages.length ?? 0;
  useEffect(() => {
    if (!data) return;
    if (seen.current === null || open) seen.current = count;
    const unread = data.messages.slice(seen.current).filter((message) => message.senderId !== meId).length;
    unreadRef.current?.(unread);
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [data, count, open, meId]);

  async function send() {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    const { error: rpcError } = await supabase.rpc("chat_send_meeting_message", { target: callId, content });
    setSending(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setDraft("");
    setVersion((value) => value + 1);
    window.dispatchEvent(new Event("gg-meeting-chat-changed"));
  }

  const canEditAgenda = data?.organiserId === meId && (data.status === "active" || data.status === "ringing");

  async function saveAgenda() {
    if (!data || agendaDraft === null) return;
    const { error: rpcError } = await supabase.rpc("chat_set_meeting_details", { target: callId, title: data.title, agenda: agendaDraft });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setAgendaDraft(null);
    setVersion((value) => value + 1);
  }

  return (
    <section aria-label="Meeting chat" className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-2 border-b border-[var(--border)] px-3 py-3">
        <MessageSquare className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold">{data?.title ?? "Meeting chat"}</h2>
          <p className="truncate text-[11px] text-[var(--text-muted)]">
            Meeting chat{data ? ` · ${names[data.organiserId] ?? "Organiser"} · ${new Date(data.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}
          </p>
          {canEditAgenda && agendaDraft !== null ? (
            <form className="mt-2 space-y-1" onSubmit={(event) => { event.preventDefault(); void saveAgenda(); }}>
              <textarea autoFocus value={agendaDraft} maxLength={2000} rows={2} aria-label="Meeting agenda" onChange={(event) => setAgendaDraft(event.target.value)} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-xs" />
              <div className="flex gap-2 text-xs font-semibold">
                <button type="submit" className="text-[var(--accent)]">Save</button>
                <button type="button" onClick={() => setAgendaDraft(null)}>Cancel</button>
              </div>
            </form>
          ) : (
            <>
              {data?.agenda ? <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">{data.agenda}</p> : null}
              {canEditAgenda ? (
                <button type="button" onClick={() => setAgendaDraft(data?.agenda ?? "")} className="mt-1 text-[11px] font-semibold text-[var(--accent)]">{data?.agenda ? "Edit agenda" : "Add agenda"}</button>
              ) : null}
            </>
          )}
        </div>
        {onClose ? (
          <button type="button" aria-label="Close meeting chat" onClick={onClose} className="rounded-full p-1 hover:bg-[var(--bg-elevated)]"><X className="size-4" /></button>
        ) : null}
      </header>
      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {error ? <p role="alert" className="text-xs text-rose-600">{error}</p> : null}
        {data && count === 0 ? <p className="py-6 text-center text-xs text-[var(--text-muted)]">No messages in this meeting yet.</p> : null}
        {data?.messages.map((message) => (
          <article key={message.id} className={`rounded-xl px-3 py-2 ${message.senderId === meId ? "ml-6 bg-[var(--accent)]/10" : "mr-6 bg-[var(--bg-elevated)]"}`}>
            <p className="flex items-baseline justify-between gap-2 text-[11px]">
              <span className="truncate font-semibold">{message.senderId === meId ? "You" : (message.senderId && names[message.senderId]) || "Employee"}</span>
              <time className="shrink-0 text-[var(--text-muted)]" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time>
            </p>
            <p className="whitespace-pre-wrap break-words text-sm leading-5">{message.body}</p>
          </article>
        ))}
      </div>
      {data?.canPost ? (
        <form className="flex items-end gap-2 border-t border-[var(--border)] p-3" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <textarea
            value={draft}
            maxLength={4000}
            rows={compact ? 1 : 2}
            aria-label="Meeting message"
            placeholder="Message this meeting"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }}
            className="min-h-10 flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none"
          />
          <button type="submit" aria-label="Send meeting message" disabled={sending || !draft.trim()} className="rounded-xl bg-[var(--accent)] p-2.5 text-white disabled:opacity-60"><Send className="size-4" /></button>
        </form>
      ) : data ? (
        <p className="border-t border-[var(--border)] px-3 py-2 text-xs text-[var(--text-muted)]">View only. Only people who joined this meeting can post.</p>
      ) : null}
    </section>
  );
}
