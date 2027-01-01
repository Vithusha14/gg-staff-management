"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Check } from "lucide-react";
import { completeLeadReminderAction } from "@/app/staff-actions";

export function ReminderCardActions({
  followupId,
  leadId,
}: {
  followupId: string;
  leadId: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const reminderHref = `/staff/leads/centre?lead=${leadId}&tab=reminder`;

  return (
    <div className="mt-4 border-t border-[var(--border)] pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
          onClick={() => {
            setError(null);
            start(async () => {
              const result = await completeLeadReminderAction(followupId);
              if (!result.ok) {
                setError(result.message);
                return;
              }
              router.refresh();
            });
          }}
        >
          <Check className="size-3.5" aria-hidden />
          {pending ? "Saving…" : "Done"}
        </button>
        <Link
          href={reminderHref}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          <CalendarClock className="size-3.5" aria-hidden />
          Reschedule
        </Link>
      </div>
      {error ? <p className="mt-2 text-xs text-rose-600">{error}</p> : null}
    </div>
  );
}
