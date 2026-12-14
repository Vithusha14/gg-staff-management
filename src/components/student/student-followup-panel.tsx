"use client";

import { useState, useTransition } from "react";
import { requestStudentFollowupAction } from "@/app/student-actions";

type Followup = {
  id: string;
  interaction_type: string;
  notes: string;
  next_followup_at: string | null;
  created_at: string;
  outcome: string | null;
};

export function StudentFollowupPanel({ initial }: { initial: Followup[] }) {
  const [items, setItems] = useState(initial);
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    const text = notes.trim();
    if (text.length < 3) return;
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await requestStudentFollowupAction(text);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setItems((prev) => [
        {
          id: `local-${Date.now()}`,
          interaction_type: "note",
          notes: `Student follow-up request: ${text}`,
          next_followup_at: null,
          created_at: new Date().toISOString(),
          outcome: "student_request",
        },
        ...prev,
      ]);
      setNotes("");
      setNotice(res.message);
    });
  }

  return (
    <div className="space-y-4">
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

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Request a follow-up</h2>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="What would you like to discuss?"
          className="mt-3 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
        />
        <button
          type="button"
          disabled={pending || notes.trim().length < 3}
          onClick={submit}
          className="mt-3 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send request"}
        </button>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Upcoming & recent</h2>
        {!items.length ? (
          <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
            No follow-ups or appointments yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                    {item.interaction_type}
                  </span>
                  {item.next_followup_at ? (
                    <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                      Scheduled{" "}
                      {new Date(item.next_followup_at).toLocaleString("en-LK", {
                        timeZone: "Asia/Colombo",
                      })}
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-sm text-[var(--text-primary)]">{item.notes}</p>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Logged{" "}
                  {new Date(item.created_at).toLocaleString("en-LK", {
                    timeZone: "Asia/Colombo",
                  })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
