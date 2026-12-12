"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, MessageCircle } from "lucide-react";
import { logWhatsAppFollowupAction } from "@/app/email-actions";
import { buildWhatsAppLink, isValidLeadPhone } from "@/lib/email/whatsapp";
import type { CommLead } from "@/lib/comms/load-hub";

export function WhatsAppPanel({
  leads,
  defaultMessage,
}: {
  leads: CommLead[];
  defaultMessage?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState(
    defaultMessage ??
      "Hi {{name}}, this is Global Guidance. How can we help with your study plans?",
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((l) => {
      if (!q) return true;
      return (
        l.student_name.toLowerCase().includes(q) ||
        (l.student_phone ?? "").includes(q) ||
        l.status.toLowerCase().includes(q)
      );
    });
  }, [leads, query]);

  function openWhatsApp(lead: CommLead) {
    setNotice(null);
    const personalized = message.replaceAll("{{name}}", lead.student_name);
    const link = buildWhatsAppLink(lead.student_phone, personalized);
    if (!link) {
      setNotice("This lead does not have a valid phone number for WhatsApp.");
      return;
    }
    window.open(link, "_blank", "noopener,noreferrer");
    setSelectedId(lead.id);
    start(async () => {
      const res = await logWhatsAppFollowupAction({
        leadId: lead.id,
        notes: `Opened WhatsApp Click-to-Chat.\nMessage draft: ${personalized}`,
        outcome: "whatsapp_opened",
      });
      setNotice(res.message);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-emerald-600 text-white">
            <MessageCircle className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">WhatsApp Click-to-Chat</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Opens WhatsApp Web/App with the lead&apos;s number. Incoming chats are not synced
              automatically — log outcomes after you talk.
            </p>
          </div>
        </div>
        <label className="mt-4 block text-xs font-semibold text-[var(--text-muted)]">
          Optional message (use {"{{name}}"} for lead name)
          <textarea
            className="mt-1 min-h-20 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
        <input
          className="mt-3 h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          placeholder="Search leads by name, phone, or status…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {notice ? (
          <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">{notice}</p>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
          No accessible leads with your current assignment.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((lead) => {
            const canWa = isValidLeadPhone(lead.student_phone);
            return (
              <li
                key={lead.id}
                className={`rounded-2xl border bg-[var(--bg-card)] p-4 shadow-sm ${
                  selectedId === lead.id ? "border-emerald-500" : "border-[var(--border)]"
                }`}
              >
                <p className="font-semibold text-[var(--text-primary)]">{lead.student_name}</p>
                <p className="mt-1 text-xs capitalize text-[var(--text-muted)]">{lead.status}</p>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  {lead.student_phone || "No phone on file"}
                </p>
                <button
                  type="button"
                  disabled={pending || !canWa}
                  onClick={() => openWhatsApp(lead)}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                  Open WhatsApp
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
