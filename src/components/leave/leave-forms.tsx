"use client";

import { useActionState } from "react";
import {
  cancelLeaveRequestAction,
  createLeaveRequestAction,
  decideLeaveRequestAction,
  reviewLeaveRequestAction,
  type LeaveActionState,
} from "@/app/leave-actions";

const initialState: LeaveActionState = {};

function FormMessage({ state }: { state: LeaveActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "success" ? "status" : "alert"}
      className={
        state.status === "success"
          ? "text-sm text-emerald-700"
          : "text-sm text-red-700"
      }
    >
      {state.message}
    </p>
  );
}

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

export function LeaveRequestForm() {
  const [state, formAction, pending] = useActionState(
    createLeaveRequestAction,
    initialState,
  );
  return (
    <form action={formAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">Request leave</h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium text-slate-700">
          Leave type
          <select name="leave_type" required className={inputClass} defaultValue="annual">
            <option value="annual">Annual</option>
            <option value="sick">Sick</option>
            <option value="personal">Personal</option>
            <option value="maternity">Maternity</option>
            <option value="paternity">Paternity</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Start date
          <input name="start_date" type="date" required className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          End date
          <input name="end_date" type="date" required className={inputClass} />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Reason
        <textarea name="reason" required maxLength={2000} rows={3} className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60"
        >
          {pending ? "Submitting..." : "Submit request"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function LeaveReviewForm({
  id,
  mode,
}: {
  id: string;
  mode: "cancel" | "hr" | "admin";
}) {
  const action =
    mode === "cancel"
      ? cancelLeaveRequestAction
      : mode === "hr"
        ? reviewLeaveRequestAction
        : decideLeaveRequestAction;
  const [state, formAction, pending] = useActionState(action, initialState);

  if (mode === "cancel") {
    return (
      <form action={formAction} className="mt-3 flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={id} />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {pending ? "Cancelling..." : "Cancel request"}
        </button>
        <FormMessage state={state} />
      </form>
    );
  }

  return (
    <form action={formAction} className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="id" value={id} />
      <label className="text-xs font-semibold text-slate-600">
        {mode === "hr" ? "Recommendation" : "Decision"}
        <select
          name={mode === "hr" ? "recommendation" : "decision"}
          required
          defaultValue={mode === "hr" ? "approve" : "approved"}
          className={inputClass}
        >
          {mode === "hr" ? (
            <>
              <option value="approve">Recommend approve</option>
              <option value="reject">Recommend reject</option>
            </>
          ) : (
            <>
              <option value="approved">Approve</option>
              <option value="rejected">Reject</option>
            </>
          )}
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Review note
        <textarea name="note" maxLength={2000} rows={2} className={inputClass} />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60"
      >
        {pending ? "Saving..." : mode === "hr" ? "Send recommendation" : "Save decision"}
      </button>
      <div className="sm:col-span-3">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
