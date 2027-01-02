"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Heart, Pin, Star } from "lucide-react";
import { ChatBody } from "@/components/connect/chat-body";
import { CHAT_LIKE, chatHandle, chatInitials, isChatAudio, isChatHtml, isChatImage } from "@/lib/connect/chat-format";
import { createClient } from "@/lib/supabase/client";
import type { ConnectAttachment, ConnectReaction } from "@/lib/connect/types";

export function ChatBubble({
  mine,
  name,
  username,
  createdAt,
  edited,
  body,
  deleted,
  reply,
  attachments,
  reactions,
  liked,
  likeCount,
  starred,
  pinned,
  showMeta = true,
  compact = false,
  actions,
  onLike,
  onStar,
  onPin,
  onReact,
}: {
  mine: boolean;
  name: string;
  username: string;
  createdAt: string;
  edited?: boolean;
  body: string;
  deleted?: boolean;
  reply?: boolean;
  attachments: ConnectAttachment[];
  reactions?: ConnectReaction[];
  liked: boolean;
  likeCount: number;
  starred: boolean;
  pinned: boolean;
  showMeta?: boolean;
  compact?: boolean;
  actions?: ReactNode;
  onLike?: () => void;
  onStar?: () => void;
  onPin?: () => void;
  onReact?: (emoji: string) => void;
}) {
  const chips = reactionChips(reactions ?? []);
  return (
    <article className={`group flex items-start gap-2 ${mine ? "flex-row-reverse" : ""} ${showMeta ? "mt-3" : "mt-1"}`}>
      {showMeta ? (
        <span className={`mt-5 flex size-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${mine ? "bg-sky-600" : "bg-slate-500"}`}>
          {chatInitials(name)}
        </span>
      ) : (
        <span className="size-8 shrink-0" aria-hidden />
      )}
      <div className={`flex min-w-0 flex-col ${compact ? "max-w-[92%]" : "max-w-[78%]"} ${mine ? "items-end" : "items-start"}`}>
        {showMeta ? (
          <p className={`mb-1 flex max-w-full flex-wrap items-baseline gap-x-1.5 text-[11px] ${mine ? "justify-end" : ""}`}>
            <span className="truncate font-semibold text-[var(--text-primary)]">{mine ? "You" : name}</span>
            <span className="truncate text-[var(--text-muted)]">@{chatHandle(name, username)}</span>
            <time className="shrink-0 text-[var(--text-muted)]" dateTime={createdAt}>
              {new Date(createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
            </time>
            {edited ? <span className="text-[var(--text-muted)]">edited</span> : null}
            {pinned ? <span className="font-semibold text-amber-500">Pinned</span> : null}
          </p>
        ) : null}
        <div
          className={`max-w-full rounded-2xl px-3.5 py-2 shadow-sm ${
            mine
              ? "rounded-br-md bg-sky-500 text-white"
              : "rounded-bl-md border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
          } ${deleted ? "italic opacity-80" : ""}`}
        >
          {reply ? <p className={`mb-1 text-[11px] ${mine ? "text-sky-100" : "text-[var(--text-muted)]"}`}>Reply to an earlier message</p> : null}
          {deleted ? <p className="text-sm">This message was removed.</p> : body && !voiceOnly(body, attachments) ? <ChatBody body={body} mine={mine} /> : null}
          {attachments.map((file) => (
            <ChatFile key={file.id} file={file} mine={mine} />
          ))}
        </div>
        {!deleted ? (
          <div className={`mt-1 flex min-h-6 flex-wrap items-center gap-1.5 ${mine ? "justify-end" : ""}`}>
            {likeCount > 0 || liked ? (
              <button type="button" className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] ${liked ? "bg-rose-500/15 text-rose-400" : "text-[var(--text-muted)]"}`} onClick={onLike}>
                <Heart className={`size-3 ${liked ? "fill-current" : ""}`} />
                {likeCount}
              </button>
            ) : null}
            {chips.map((chip) => (
              <button key={chip.emoji} type="button" className="rounded-full bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px]" onClick={() => onReact?.(chip.emoji)}>
                {chip.emoji} {chip.count}
              </button>
            ))}
            {starred ? (
              <button type="button" aria-label="Unstar message" className="text-amber-400" onClick={onStar}>
                <Star className="size-3.5 fill-current" />
              </button>
            ) : null}
            {pinned ? (
              <button type="button" aria-label="Unpin message" className="text-amber-400" onClick={onPin}>
                <Pin className="size-3.5" />
              </button>
            ) : null}
            <div className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-muted)] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              {onLike && likeCount === 0 && !liked ? (
                <button type="button" className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-[var(--bg-elevated)] hover:text-rose-400" onClick={onLike}>
                  <Heart className="size-3" />
                  Like
                </button>
              ) : null}
              {onStar && !starred ? (
                <button type="button" aria-label="Star message" className="rounded-full p-1 hover:bg-[var(--bg-elevated)]" onClick={onStar}>
                  <Star className="size-3.5" />
                </button>
              ) : null}
              {onPin && !pinned ? (
                <button type="button" aria-label="Pin message" className="rounded-full p-1 hover:bg-[var(--bg-elevated)]" onClick={onPin}>
                  <Pin className="size-3.5" />
                </button>
              ) : null}
              {onReact
                ? ["👍", "✅", "🎉"].map((emoji) => (
                    <button key={emoji} type="button" className="rounded-full px-1 py-0.5 hover:bg-[var(--bg-elevated)]" onClick={() => onReact(emoji)}>
                      {emoji}
                    </button>
                  ))
                : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[var(--text-muted)]">{actions}</div> : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function reactionChips(reactions: ConnectReaction[]) {
  const map = new Map<string, number>();
  for (const reaction of reactions) {
    if (reaction.emoji === CHAT_LIKE) continue;
    map.set(reaction.emoji, (map.get(reaction.emoji) ?? 0) + 1);
  }
  return [...map.entries()].map(([emoji, count]) => ({ emoji, count }));
}

function voiceOnly(body: string, attachments: ConnectAttachment[]) {
  return attachments.length === 1 && isChatAudio(attachments[0]?.mime, attachments[0]?.name ?? "") && (body === "Voice message" || body === attachments[0]?.name);
}

function ChatFile({ file, mine }: { file: ConnectAttachment; mine: boolean }) {
  const image = isChatImage(file.mime, file.name);
  const audio = isChatAudio(file.mime, file.name);
  const html = isChatHtml(file.mime, file.name);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!image && !audio) return;
    let cancelled = false;
    void createClient()
      .storage.from("gg-connect-files")
      .createSignedUrl(file.path, 3600)
      .then(({ data }) => {
        if (!cancelled) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [file.path, image, audio]);

  async function open() {
    const supabase = createClient();
    const { data } = await supabase.storage.from("gg-connect-files").createSignedUrl(file.path, 120);
    if (!data?.signedUrl) return;
    if (html) {
      const response = await fetch(data.signedUrl);
      const blob = await response.blob();
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(href);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener");
  }

  if (image && url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={file.name} className="mt-2 max-h-48 rounded-xl object-cover" />
    );
  }

  if (audio) {
    return url ? (
      <audio controls preload="metadata" src={url} className="mt-2 h-10 w-56 max-w-full" aria-label="Voice message" />
    ) : (
      <p className={`mt-2 text-xs ${mine ? "text-sky-100" : "text-[var(--text-muted)]"}`}>Loading voice message…</p>
    );
  }

  return (
    <button type="button" onClick={() => void open()} className={`mt-2 block max-w-full rounded-xl px-2.5 py-2 text-left text-xs font-semibold ${mine ? "bg-white/15 text-white" : "bg-sky-500/10 text-sky-700 dark:text-sky-200"}`}>
      <span className="block break-all">{html ? "HTML · " : ""}{file.name}</span>
    </button>
  );
}
