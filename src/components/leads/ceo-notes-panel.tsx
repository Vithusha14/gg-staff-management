"use client";

import { useActionState } from "react";
import { updateLeadCeoNotesAction, type PositionActionState } from "@/app/position-actions";

const initial: PositionActionState = {};

export function CeoNotesPanel({
  leadId,
  initialNotes,
}: {
  leadId: string;
  initialNotes: string | null;
}) {
  const [state, action, pending] = useActionState(updateLeadCeoNotesAction, initial);

  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 shadow-sm dark:border-indigo-500/30 dark:bg-indigo-500/10 sm:p-6">
      <h2 className="text-base font-bold text-slate-900 dark:text-[var(--text-primary)]">
        CEO Notes
      </h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-[var(--text-muted)]">
        Private Founder &amp; CEO notes on this student file. Visible to Admin only.
      </p>
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="lead_id" value={leadId} />
        <textarea
          name="ceo_notes"
          defaultValue={initialNotes ?? ""}
          rows={5}
          maxLength={8000}
          placeholder="Strategic notes, partner context, approval remarks…"
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-[var(--border)] dark:bg-[var(--bg-card)] dark:text-[var(--text-primary)]"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save CEO notes"}
          </button>
          {state.message ? (
            <p
              className={`text-sm font-medium ${
                state.status === "error" ? "text-rose-700" : "text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {state.message}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
