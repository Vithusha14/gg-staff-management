"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { GraduationCap, MessageSquare, Search, Send } from "lucide-react";
import {
  listStudentLeadMessagesAction,
  replyStudentMessageAction,
  type LeadChatMessage,
} from "@/app/student-actions";
import type { CommLead } from "@/lib/comms/load-hub";

function fmt(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export function LeadChatPanel({
  leads,
  currentUserId,
  initialLeadId = null,
}: {
  leads: CommLead[];
  currentUserId: string;
  initialLeadId?: string | null;
}) {
  const portalLeads = useMemo(
    () => leads.filter((l) => Boolean(l.student_user_id)),
    [leads],
  );
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    initialLeadId && portalLeads.some((l) => l.id === initialLeadId)
      ? initialLeadId
      : portalLeads[0]?.id ?? null,
  );
  const [messages, setMessages] = useState<LeadChatMessage[]>([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, start] = useTransition();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return portalLeads.filter((l) => {
      if (!q) return true;
      return (
        l.student_name.toLowerCase().includes(q) ||
        (l.student_email ?? "").toLowerCase().includes(q) ||
        (l.student_phone ?? "").includes(q)
      );
    });
  }, [portalLeads, query]);

  const selected = portalLeads.find((l) => l.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    void listStudentLeadMessagesAction(selectedId).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.message);
        setMessages([]);
        return;
      }
      setMessages(res.messages);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, selectedId]);

  function send() {
    if (!selectedId) return;
    const text = body.trim();
    if (!text) return;
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await replyStudentMessageAction({ leadId: selectedId, body: text });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          sender_id: currentUserId,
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
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
      <div className="border-b border-[var(--border)] px-4 py-3 sm:px-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-sky-600 text-white">
            <GraduationCap className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Lead Chat</h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Chat with students who have a Student Portal account. Messages sync with their
              Communication page.
            </p>
          </div>
        </div>
      </div>

      {!portalLeads.length ? (
        <p className="px-4 py-12 text-center text-sm text-[var(--text-muted)] sm:px-5">
          No portal-linked leads yet. Invite a lead to the Student Portal, then chat here.
        </p>
      ) : (
        <div className="grid min-h-[28rem] lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="border-b border-[var(--border)] lg:border-b-0 lg:border-r">
            <div className="border-b border-[var(--border)] p-3">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search leads…"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] pl-8 pr-2 text-xs text-[var(--text-primary)] outline-none focus:border-sky-500"
                />
              </label>
            </div>
            <ul className="max-h-56 overflow-y-auto lg:max-h-[32rem]">
              {filtered.map((lead) => {
                const active = lead.id === selectedId;
                return (
                  <li key={lead.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(lead.id)}
                      className={`flex w-full flex-col gap-0.5 border-b border-[var(--border)] px-3 py-2.5 text-left transition ${
                        active
                          ? "bg-sky-600/15 text-[var(--text-primary)]"
                          : "hover:bg-[var(--bg-elevated)]"
                      }`}
                    >
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {lead.student_name}
                      </span>
                      <span className="truncate text-[11px] text-[var(--text-muted)]">
                        {lead.student_email || lead.student_phone || "Portal linked"}
                      </span>
                    </button>
                  </li>
                );
              })}
              {!filtered.length ? (
                <li className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
                  No matches.
                </li>
              ) : null}
            </ul>
          </aside>

          <section className="flex min-h-[22rem] flex-col">
            {selected ? (
              <>
                <header className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
                  <MessageSquare className="size-4 text-sky-600" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                      {selected.student_name}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {selected.student_email || "Student portal chat"}
                    </p>
                  </div>
                </header>

                {notice ? (
                  <p className="border-b border-emerald-500/20 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                    {notice}
                  </p>
                ) : null}
                {error ? (
                  <p className="border-b border-rose-500/20 bg-rose-500/10 px-4 py-2 text-xs text-rose-600">
                    {error}
                  </p>
                ) : null}

                <div className="flex-1 space-y-2 overflow-y-auto bg-[var(--bg-elevated)]/40 px-4 py-3">
                  {loading ? (
                    <p className="py-10 text-center text-sm text-[var(--text-muted)]">
                      Loading messages…
                    </p>
                  ) : messages.length ? (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                          m.mine
                            ? "ml-auto bg-sky-600 text-white"
                            : "bg-[var(--bg-card)] text-[var(--text-primary)] ring-1 ring-[var(--border)]"
                        }`}
                      >
                        <p
                          className={`text-[10px] font-semibold ${
                            m.mine ? "text-sky-100" : "text-[var(--text-muted)]"
                          }`}
                        >
                          {m.sender_label}
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap">{m.body}</p>
                        <p
                          className={`mt-1 text-[10px] ${
                            m.mine ? "text-sky-100/80" : "text-[var(--text-muted)]"
                          }`}
                        >
                          {fmt(m.created_at)}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="py-10 text-center text-sm text-[var(--text-muted)]">
                      No messages yet. Say hello to start the chat.
                    </p>
                  )}
                  <div ref={bottomRef} />
                </div>

                <footer className="flex gap-2 border-t border-[var(--border)] p-3">
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={2}
                    placeholder={`Message ${selected.student_name}…`}
                    className="min-h-[2.75rem] flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={pending || !body.trim()}
                    onClick={send}
                    className="inline-flex h-11 items-center gap-1.5 self-end rounded-xl bg-sky-600 px-3 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    <Send className="size-3.5" aria-hidden />
                    {pending ? "…" : "Send"}
                  </button>
                </footer>
              </>
            ) : (
              <p className="m-auto px-4 py-12 text-center text-sm text-[var(--text-muted)]">
                Select a lead to open the chat.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
