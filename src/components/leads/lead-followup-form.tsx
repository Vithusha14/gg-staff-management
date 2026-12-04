"use client";

import { useActionState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { addLeadFollowupAction } from "@/app/staff-actions";
import type { LeadActionState } from "@/lib/leads/types";
import { FOLLOWUP_TYPES } from "@/lib/leads/types";

const initialState: LeadActionState = {};

export function LeadFollowupForm({ leadId }: { leadId: string }) {
  const [state, formAction, isPending] = useActionState(
    addLeadFollowupAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="lead_id" value={leadId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="mb-2 block text-sm font-semibold text-slate-700">
            Interaction type
          </span>
          <select
            name="interaction_type"
            defaultValue="call"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          >
            {FOLLOWUP_TYPES.map((type) => (
              <option key={type} value={type}>
                {{
                  call: "Phone call",
                  whatsapp: "WhatsApp",
                  email: "Email",
                  meeting: "Meeting",
                  other: "Other",
                  message: "Message (legacy)",
                  note: "Note",
                }[type]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-2 block text-sm font-semibold text-slate-700">
            Next follow-up (Sri Lanka time)
          </span>
          <span className="relative block">
            <CalendarClock
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="datetime-local"
              name="next_followup_at"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
            />
          </span>
          <span className="mt-1.5 block text-xs text-slate-500">
            Time is saved in Asia/Colombo.
          </span>
        </label>
        <label className="sm:col-span-2">
          <span className="mb-2 block text-sm font-semibold text-slate-700">
            Follow-up notes
          </span>
          <textarea
            name="notes"
            required
            rows={3}
            maxLength={5000}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          />
          {state.fieldErrors?.notes ? (
            <span className="mt-1 block text-xs text-red-700">
              {state.fieldErrors.notes}
            </span>
          ) : null}
        </label>
        <label className="sm:col-span-2">
          <span className="mb-2 block text-sm font-semibold text-slate-700">
            Outcome (optional)
          </span>
          <textarea
            name="outcome"
            rows={2}
            maxLength={1000}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
          />
        </label>
      </div>
      {state.message ? (
        <p
          role={state.status === "success" ? "status" : "alert"}
          className={
            state.status === "success"
              ? "text-sm text-emerald-800"
              : "text-sm text-red-700"
          }
        >
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={isPending}
        aria-busy={isPending}
        className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Plus aria-hidden="true" className="size-4" />
        {isPending ? "Saving..." : "Add follow-up"}
      </button>
    </form>
  );
}
