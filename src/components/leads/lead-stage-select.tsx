"use client";

import { useActionState } from "react";
import { updateLeadStatusAction } from "@/app/staff-actions";
import { LEAD_STATUSES, getLeadStatusLabel, type LeadActionState, type Lead } from "@/lib/leads/types";

const initialState: LeadActionState = {};

export function LeadStageSelect({
  leadId,
  status,
}: {
  leadId: string;
  status: Lead["status"];
}) {
  const [state, action, pending] = useActionState(updateLeadStatusAction, initialState);
  return (
    <form action={action} onClick={(event) => event.stopPropagation()}>
      <input type="hidden" name="id" value={leadId} />
      <label className="sr-only" htmlFor={`lead-status-${leadId}`}>Lead status</label>
      <select
        id={`lead-status-${leadId}`}
        name="status"
        defaultValue={status}
        disabled={pending}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="max-w-40 rounded-full border border-[#344267] bg-[#19233a] px-3 py-1.5 text-xs font-semibold text-[#d5def0] outline-none focus:border-[#6179ff]"
      >
        {LEAD_STATUSES.map((item) => (
          <option key={item} value={item}>{getLeadStatusLabel(item)}</option>
        ))}
      </select>
      <span className="sr-only" role={state.status === "error" ? "alert" : "status"}>
        {state.message ?? ""}
      </span>
    </form>
  );
}
