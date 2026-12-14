"use client";

import { useState, useTransition } from "react";
import { sendStudentMessageAction } from "@/app/student-actions";

type Message = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  mine: boolean;
  sender_label: string;
};

export function StudentCommunicationPanel({
  counsellorName,
  initialMessages,
}: {
  counsellorName: string | null;
  initialMessages: Message[];
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [body, setBody] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function send() {
    const text = body.trim();
    if (!text) return;
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await sendStudentMessageAction(text);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          sender_id: "me",
          body: text,
          created_at: new Date().toISOString(),
          mine: true,
          sender_label: "You",
        },
      ]);
      setBody("");
      setNotice(res.message);
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-secondary)]">
        Messaging {counsellorName || "your assigned counsellor"}.
      </p>
      {notice ? (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600">
          {error}
        </p>
      ) : null}
      <ul className="max-h-[28rem] space-y-2 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
        {messages.length ? (
          messages.map((m) => (
            <li
              key={m.id}
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                m.mine
                  ? "ml-auto bg-sky-600 text-white"
                  : "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
              }`}
            >
              <p className={`text-[10px] font-semibold ${m.mine ? "text-sky-100" : "text-[var(--text-muted)]"}`}>
                {m.sender_label}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap">{m.body}</p>
              <p className={`mt-1 text-[10px] ${m.mine ? "text-sky-100/80" : "text-[var(--text-muted)]"}`}>
                {new Date(m.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
              </p>
            </li>
          ))
        ) : (
          <li className="py-8 text-center text-sm text-[var(--text-muted)]">
            No messages yet. Say hello to your counsellor.
          </li>
        )}
      </ul>
      <div className="flex flex-col gap-2 sm:flex-row">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder="Write a message…"
          className="min-h-20 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
        />
        <button
          type="button"
          disabled={pending || !body.trim()}
          onClick={send}
          className="h-11 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-50 sm:self-end"
        >
          {pending ? "Sending…" : "Send"}
        </button>
      </div>
    </div>
  );
}
