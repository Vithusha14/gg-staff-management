"use client";

import { useActionState } from "react";
import { updateLeadAssignmentAction } from "@/app/staff-actions";
import type { LeadActionState, StaffAssignee } from "@/lib/leads/types";
import { getAssigneeName } from "@/lib/leads/types";

const initialState: LeadActionState = {};

export function LeadAssignmentForm({
  leadId,
  assignedTo,
  staff,
}: {
  leadId: string;
  assignedTo: string | null;
  staff: StaffAssignee[];
}) {
  const [state, action, pending] = useActionState(updateLeadAssignmentAction, initialState);
  return (
    <form action={action} className="flex min-w-52 items-center gap-2">
      <input type="hidden" name="id" value={leadId} />
      <label className="sr-only" htmlFor={`assignee-${leadId}`}>Assign lead</label>
      <select id={`assignee-${leadId}`} name="assigned_to" defaultValue={assignedTo ?? ""} className="h-9 min-w-36 rounded-lg border border-slate-200 bg-white px-2 text-xs">
        <option value="">Unassigned</option>
        {staff.map((person) => <option key={person.id} value={person.id}>{getAssigneeName(person)}{person.employment_status === "on_leave" ? " (on leave)" : ""}</option>)}
      </select>
      <button type="submit" disabled={pending} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-sky-800 disabled:opacity-50">
        {pending ? "..." : "Save"}
      </button>
      {state.message ? <span role={state.status === "success" ? "status" : "alert"} className="sr-only">{state.message}</span> : null}
    </form>
  );
}
