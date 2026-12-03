"use client";

import { useActionState } from "react";
import { Save } from "lucide-react";
import { updateAssignedLeadStatusAction } from "@/app/staff-actions";
import type { LeadActionState, Lead } from "@/lib/leads/types";
import { getLeadStatusLabel, LEAD_STATUSES } from "@/lib/leads/types";

const initialState: LeadActionState = {};

export function LeadStatusForm({ lead }: { lead: Lead }) {
  const [state, formAction, isPending] = useActionState(
    updateAssignedLeadStatusAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={lead.id} />
      <label className="block">
        <span className="mb-2 block text-sm font-semibold text-slate-700">
          Update lead status
        </span>
        <select
          name="status"
          defaultValue={lead.status}
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100"
        >
          {LEAD_STATUSES.map((status) => (
            <option key={status} value={status}>
              {getLeadStatusLabel(status)}
            </option>
          ))}
        </select>
      </label>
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
        className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60"
      >
        <Save aria-hidden="true" className="size-4" />
        {isPending ? "Saving..." : "Update status"}
      </button>
    </form>
  );
}
