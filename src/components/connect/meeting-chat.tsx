"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, Pin, X } from "lucide-react";
import { ChatBubble } from "@/components/connect/chat-bubble";
import { ChatComposer, type ChatMentionPerson } from "@/components/connect/chat-composer";
import { ChatEditPanel } from "@/components/connect/chat-edit";
import { CHAT_LIKE, chatAttachmentBody, chatFileError, chatHandle, fileMime, sameChatGroup, setupMessage } from "@/lib/connect/chat-format";
import type { ConnectAttachment, ConnectReaction } from "@/lib/connect/types";
import { createClient } from "@/lib/supabase/client";

type MeetingEvent = "muted" | "unmuted" | "camera_on" | "camera_off" | "screen_on" | "screen_off" | "reconnected";

export type MeetingMessage = {
  id: string;
  senderId: string | null;
  body: string;
  createdAt: string;
  attachments?: ConnectAttachment[];
  reactions?: ConnectReaction[];
  starred?: boolean;
  pinned?: boolean;
};

export type MeetingChatSummary = { id: string; channelId: string; title: string; status: string; createdAt: string; messages: number };

type ChatData = {
  id: string;
  channelId?: string;
  title: string;
  agenda: string | null;
  status: string;
  organiserId: string;
  createdAt: string;
  canPost: boolean;
  messages: MeetingMessage[];
  pins?: { id: string; body: string }[];
};

export function logMeetingEvent(callId: string, event: MeetingEvent) {
  void createClient().rpc("chat_add_meeting_event", { target: callId, event_kind: event }).then(() => undefined);
}

export function MeetingChat({
  callId,
  meId,
  names,
  handles = {},
  people = [],
  open = true,
  compact = false,
  onUnread,
  onClose,
}: {
  callId: string;
  meId: string;
  names: Record<string, string>;
  handles?: Record<string, string>;
  people?: ChatMentionPerson[];
  open?: boolean;
  compact?: boolean;
  onUnread?: (count: number) => void;
  onClose?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [data, setData] = useState<ChatData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0);
  const [agendaDraft, setAgendaDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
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
      setData(next);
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
    const file = pendingFile;
    if ((!content && !file) || sending) return;
    if (file && !data?.channelId) {
      setError("File uploads in meeting chat need the latest database update. Run supabase/scripts/gg_connect_chat_features.sql in the Supabase SQL editor.");
      return;
    }
    setSending(true);
    let attachment: { path: string; name: string; mime: string; size: number } | null = null;
    if (file && data?.channelId) {
      const mime = fileMime(file);
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
      const path = `${data.channelId}/${meId}/${crypto.randomUUID()}-${safe}`;
      const uploaded = await supabase.storage.from("gg-connect-files").upload(path, file, { contentType: mime, upsert: false });
      if (uploaded.error) {
        setSending(false);
        setError(setupMessage(uploaded.error.message));
        return;
      }
      attachment = { path, name: file.name, mime, size: file.size };
    }
    const { error: rpcError } = await supabase.rpc("chat_send_meeting_message", {
      target: callId,
      content: chatAttachmentBody(content, file),
      attachment,
    });
    setSending(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setDraft("");
    setPendingFile(null);
    setVersion((value) => value + 1);
    window.dispatchEvent(new Event("gg-meeting-chat-changed"));
  }

  function attach(file: File) {
    const fileProblem = chatFileError(file);
    if (fileProblem) {
      setError(fileProblem);
      return;
    }
    setError(null);
    setPendingFile(file);
  }

  async function saveEdit(messageId: string, content: string) {
    const { error: rpcError } = await supabase.rpc("chat_edit_meeting_message", { message: messageId, content });
    if (rpcError) setError(setupMessage(rpcError.message));
    setEditing(null);
    setVersion((value) => value + 1);
  }

  async function act(name: string, args: Record<string, unknown>) {
    const { error: rpcError } = await supabase.rpc(name, args);
    if (rpcError) setError(setupMessage(rpcError.message));
    else setVersion((value) => value + 1);
  }

  const canEditAgenda = data?.organiserId === meId && (data.status === "active" || data.status === "ringing");
  const pinned = data?.pins?.[0];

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
      <header className="flex items-start gap-2 border-b border-[var(--border)] px-4 py-3">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-[var(--accent)]">
          <MessageSquare className="size-4" />
        </span>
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
      {pinned ? (
        <p className="flex items-start gap-2 border-b border-amber-300/40 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
          <Pin className="mt-0.5 size-3.5 shrink-0" />
          <span className="line-clamp-2">{pinned.body}</span>
        </p>
      ) : null}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {error ? <p role="alert" className="text-xs text-rose-600">{error}</p> : null}
        {data && count === 0 ? <p className="py-6 text-center text-xs text-[var(--text-muted)]">No messages in this meeting yet.</p> : null}
        {data?.messages.map((message, index) => {
          const mine = message.senderId === meId;
          const name = message.senderId === meId ? "You" : (message.senderId && names[message.senderId]) || "Employee";
          const previous = data.messages[index - 1];
          const grouped = sameChatGroup(
            previous?.senderId ? { senderId: previous.senderId, createdAt: previous.createdAt } : null,
            { senderId: message.senderId ?? "", createdAt: message.createdAt },
          );
          const reactions = message.reactions ?? [];
          const likes = reactions.filter((reaction) => reaction.emoji === CHAT_LIKE);
          const files = message.attachments ?? [];
          if (editing === message.id) {
            return (
              <div key={message.id}>
                <ChatBubble
                  mine={mine}
                  name={mine ? names[meId] ?? "You" : name}
                  username={chatHandle(mine ? names[meId] ?? "You" : name, message.senderId ? handles[message.senderId] : null)}
                  createdAt={message.createdAt}
                  body={message.body}
                  attachments={files}
                  liked={false}
                  likeCount={0}
                  starred={false}
                  pinned={false}
                  showMeta={!grouped}
                  compact
                />
                <ChatEditPanel
                  initial={message.body}
                  onCancel={() => setEditing(null)}
                  onSave={(value) => void saveEdit(message.id, value)}
                />
              </div>
            );
          }
          return (
            <ChatBubble
              key={message.id}
              mine={mine}
              name={mine ? names[meId] ?? "You" : name}
              username={chatHandle(mine ? names[meId] ?? "You" : name, message.senderId ? handles[message.senderId] : null)}
              createdAt={message.createdAt}
              body={message.body}
              attachments={files}
              reactions={reactions}
              liked={likes.some((reaction) => reaction.userId === meId)}
              likeCount={likes.length}
              starred={Boolean(message.starred)}
              pinned={Boolean(message.pinned)}
              showMeta={!grouped}
              compact
              onLike={() => void act("chat_like_meeting_message", { message: message.id })}
              onStar={() => void act("chat_star_meeting_message", { message: message.id, should_star: !message.starred })}
              onPin={() => void act("chat_pin_meeting_message", { message: message.id, should_pin: !message.pinned })}
              actions={mine ? <button type="button" onClick={() => setEditing(message.id)}>Edit</button> : null}
            />
          );
        })}
      </div>
      {data?.canPost ? (
        <div className="border-t border-[var(--border)] p-3">
          <ChatComposer
            value={draft}
            placeholder="Message this meeting"
            people={people}
            disabled={sending}
            compact={compact}
            pendingFile={pendingFile}
            onChange={setDraft}
            onSend={() => void send()}
            onAttach={attach}
            onClearFile={() => setPendingFile(null)}
          />
        </div>
      ) : data ? (
        <p className="border-t border-[var(--border)] px-3 py-2 text-xs text-[var(--text-muted)]">View only. Only people who joined this meeting can post.</p>
      ) : null}
    </section>
  );
}
