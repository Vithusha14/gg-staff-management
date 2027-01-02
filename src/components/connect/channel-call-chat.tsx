"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquare, Pin, X } from "lucide-react";
import { ChatBubble } from "@/components/connect/chat-bubble";
import { ChatComposer, type ChatMentionPerson } from "@/components/connect/chat-composer";
import { ChatEditPanel } from "@/components/connect/chat-edit";
import { CHAT_LIKE, chatAttachmentBody, chatFileError, chatHandle, fileMime, sameChatGroup, setupMessage } from "@/lib/connect/chat-format";
import { parseDetail, parseMessages, type ConnectDetail, type ConnectMessage } from "@/lib/connect/types";
import { createClient } from "@/lib/supabase/client";

export function ChannelCallChat({
  channelId,
  meId,
  names,
  handles,
  people,
  open,
  onUnread,
  onClose,
}: {
  channelId: string;
  meId: string;
  names: Record<string, string>;
  handles: Record<string, string>;
  people: ChatMentionPerson[];
  open: boolean;
  onUnread?: (count: number) => void;
  onClose?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [messages, setMessages] = useState<ConnectMessage[]>([]);
  const [detail, setDetail] = useState<ConnectDetail>({ members: [], pins: [] });
  const [stars, setStars] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [messageRes, detailRes, starRes] = await Promise.all([
        supabase.rpc("chat_messages", { target: channelId, before: null }),
        supabase.rpc("chat_channel_detail", { target: channelId }),
        supabase.rpc("chat_starred_messages", { target: channelId }),
      ]);
      if (cancelled) return;
      if (messageRes.error) setError(messageRes.error.message);
      else setMessages(parseMessages(messageRes.data));
      if (!detailRes.error) setDetail(parseDetail(detailRes.data));
      if (!starRes.error && Array.isArray(starRes.data)) setStars(starRes.data.map(String));
    }
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [channelId, supabase]);

  useEffect(() => {
    if (!open) return;
    onUnread?.(0);
  }, [open, messages.length, onUnread]);

  async function reload() {
    const { data, error: rpcError } = await supabase.rpc("chat_messages", { target: channelId, before: null });
    if (rpcError) setError(rpcError.message);
    else setMessages(parseMessages(data));
    const detailRes = await supabase.rpc("chat_channel_detail", { target: channelId });
    if (!detailRes.error) setDetail(parseDetail(detailRes.data));
  }

  async function send() {
    const text = draft.trim();
    const file = pendingFile;
    if ((!text && !file) || busy) return;
    setBusy(true);
    let attachment: { path: string; name: string; mime: string; size: number } | null = null;
    if (file) {
      const mime = fileMime(file);
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
      const path = `${channelId}/${meId}/${crypto.randomUUID()}-${safe}`;
      const uploaded = await supabase.storage.from("gg-connect-files").upload(path, file, { contentType: mime, upsert: false });
      if (uploaded.error) {
        setBusy(false);
        setError(setupMessage(uploaded.error.message));
        return;
      }
      attachment = { path, name: file.name, mime, size: file.size };
    }
    const { error: rpcError } = await supabase.rpc("chat_send_message", {
      target: channelId,
      content: chatAttachmentBody(text, file),
      reply: null,
      attachment,
    });
    setBusy(false);
    if (rpcError) setError(rpcError.message);
    else {
      setDraft("");
      setPendingFile(null);
      await reload();
    }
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
    const { error: rpcError } = await supabase.rpc("chat_edit_message", { message: messageId, content });
    if (rpcError) setError(rpcError.message);
    setEditing(null);
    await reload();
  }

  async function like(message: ConnectMessage) {
    const mine = message.reactions.some((reaction) => reaction.userId === meId && reaction.emoji === CHAT_LIKE);
    const result = mine
      ? await supabase.from("chat_message_reactions").delete().eq("message_id", message.id).eq("user_id", meId).eq("emoji", CHAT_LIKE)
      : await supabase.from("chat_message_reactions").insert({ message_id: message.id, user_id: meId, emoji: CHAT_LIKE });
    if (result.error) setError(result.error.message);
    else await reload();
  }

  async function star(messageId: string) {
    const starred = stars.includes(messageId);
    const { error: rpcError } = await supabase.rpc("chat_star_message", { message: messageId, should_star: !starred });
    if (rpcError) setError(setupMessage(rpcError.message));
    else setStars((current) => (starred ? current.filter((id) => id !== messageId) : [...current, messageId]));
  }

  async function pin(messageId: string, shouldPin: boolean) {
    const { error: rpcError } = await supabase.rpc("chat_pin_message", { message: messageId, should_pin: shouldPin });
    if (rpcError) setError(setupMessage(rpcError.message));
    else await reload();
  }

  const pinned = detail.pins[0];

  return (
    <section aria-label="Call chat" className="flex min-h-0 flex-1 flex-col bg-transparent">
      <header className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-[var(--accent)]">
          <MessageSquare className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">Call chat</h2>
          <p className="text-[11px] text-[var(--text-muted)]">Messages stay in this conversation</p>
        </div>
        {onClose ? (
          <button type="button" aria-label="Close call chat" onClick={onClose} className="rounded-full p-1 hover:bg-[var(--bg-elevated)]">
            <X className="size-4" />
          </button>
        ) : null}
      </header>
      {pinned ? (
        <p className="flex items-start gap-2 border-b border-amber-300/40 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
          <Pin className="mt-0.5 size-3.5 shrink-0" />
          <span className="line-clamp-2">{pinned.body}</span>
        </p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {error ? <p role="alert" className="text-xs text-rose-600">{error}</p> : null}
        {messages.length === 0 ? <p className="py-6 text-center text-xs text-[var(--text-muted)]">No messages yet.</p> : null}
        {messages.map((message, index) => {
          const mine = message.senderId === meId;
          const name = names[message.senderId] ?? "Team member";
          const grouped = sameChatGroup(messages[index - 1], message);
          const likes = message.reactions.filter((reaction) => reaction.emoji === CHAT_LIKE);
          if (editing === message.id) {
            return (
              <div key={message.id}>
                <ChatBubble
                  mine={mine}
                  name={name}
                  username={chatHandle(name, handles[message.senderId])}
                  createdAt={message.createdAt}
                  body={message.body}
                  attachments={message.attachments}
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
              name={name}
              username={chatHandle(name, handles[message.senderId])}
              createdAt={message.createdAt}
              edited={Boolean(message.editedAt && !message.deletedAt)}
              body={message.deletedAt ? "" : message.body}
              deleted={Boolean(message.deletedAt)}
              reply={Boolean(message.replyTo)}
              attachments={message.deletedAt ? [] : message.attachments}
              reactions={message.reactions}
              liked={likes.some((reaction) => reaction.userId === meId)}
              likeCount={likes.length}
              starred={stars.includes(message.id)}
              pinned={detail.pins.some((item) => item.id === message.id)}
              showMeta={!grouped}
              compact
              onLike={() => void like(message)}
              onStar={() => void star(message.id)}
              onPin={() => void pin(message.id, !detail.pins.some((item) => item.id === message.id))}
              actions={mine && !message.deletedAt ? <button type="button" onClick={() => setEditing(message.id)}>Edit</button> : null}
            />
          );
        })}
      </div>
      <div className="border-t border-[var(--border)] p-3">
        <ChatComposer value={draft} placeholder="Message this call" people={people} disabled={busy} compact pendingFile={pendingFile} onChange={setDraft} onSend={() => void send()} onAttach={attach} onClearFile={() => setPendingFile(null)} />
      </div>
    </section>
  );
}
