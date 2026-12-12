"use client";

import { useMemo, useState } from "react";
import type { CommHistoryItem } from "@/lib/comms/load-hub";

const CHANNELS = ["all", "whatsapp", "call", "email"] as const;

export function HistoryPanel({ items }: { items: CommHistoryItem[] }) {
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>("all");

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (channel === "all") {
        return ["whatsapp", "call", "email"].includes(item.interaction_type);
      }
      return item.interaction_type === channel;
    });
  }, [items, channel]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Communication History</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Lead follow-ups for WhatsApp, calls, and email — same records as Lead Centre.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {CHANNELS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setChannel(c)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize ${
                channel === c
                  ? "border-sky-500 bg-sky-50 text-sky-800"
                  : "border-[var(--border)] text-[var(--text-secondary)]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
          No communication history in this filter yet.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {filtered.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--text-primary)]">
                  {item.interaction_type}
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  {new Date(item.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                </span>
              </div>
              <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                {item.lead_name}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                {item.notes}
              </p>
              {item.outcome ? (
                <p className="mt-2 text-xs text-[var(--text-muted)]">Outcome: {item.outcome}</p>
              ) : null}
              {item.next_followup_at ? (
                <p className="mt-1 text-xs font-semibold text-amber-700">
                  Next:{" "}
                  {new Date(item.next_followup_at).toLocaleString("en-LK", {
                    timeZone: "Asia/Colombo",
                  })}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
