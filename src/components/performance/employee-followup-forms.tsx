"use client";

import { useActionState } from "react";
import {
  createEmployeeFollowupAction,
  updateEmployeeFollowupStatusAction,
  type EmployeeFollowupActionState,
} from "@/app/employee-followup-actions";

const initialState: EmployeeFollowupActionState = {};
const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

function Message({ state }: { state: EmployeeFollowupActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "success" ? "status" : "alert"}
      className={state.status === "success" ? "text-sm text-emerald-700" : "text-sm text-red-700"}
    >
      {state.message}
    </p>
  );
}

export function EmployeeFollowupForm({
  employees,
}: {
  employees: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(createEmployeeFollowupAction, initialState);
  return (
    <form action={action} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">Record a staff follow-up</h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium text-slate-700">
          Staff member
          <select name="employee_id" required defaultValue="" className={inputClass}>
            <option value="" disabled>Select Staff</option>
            {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Category
          <select name="category" defaultValue="performance" className={inputClass}>
            <option value="performance">Performance</option>
            <option value="attendance">Attendance</option>
            <option value="conduct">Conduct</option>
            <option value="support">Support</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Reminder
          <input name="reminder_at" type="datetime-local" className={inputClass} />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Discussion notes
        <textarea name="discussion_notes" required maxLength={5000} rows={3} className={inputClass} />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Action items
        <textarea name="action_items" maxLength={3000} rows={2} className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || employees.length === 0} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60">
          {pending ? "Saving..." : "Save follow-up"}
        </button>
        <Message state={state} />
        {employees.length === 0 ? <p className="text-sm text-slate-500">No active Staff accounts available.</p> : null}
      </div>
    </form>
  );
}

export function EmployeeFollowupStatusForm({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const [state, action, pending] = useActionState(updateEmployeeFollowupStatusAction, initialState);
  return (
    <form action={action} className="mt-4 flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="text-xs font-semibold text-slate-600">
        Status
        <select name="status" defaultValue={status} className={inputClass}>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </label>
      <button type="submit" disabled={pending} className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        {pending ? "Saving..." : "Update status"}
      </button>
      <Message state={state} />
    </form>
  );
}
