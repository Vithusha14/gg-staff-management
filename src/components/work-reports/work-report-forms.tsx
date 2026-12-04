"use client";

import { useActionState } from "react";
import {
  reviewWorkReportAction,
  submitWorkReportAction,
  type WorkReportActionState,
} from "@/app/work-report-actions";

const initialState: WorkReportActionState = {};
const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

function Message({ state }: { state: WorkReportActionState }) {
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

export function WorkReportForm() {
  const [state, action, pending] = useActionState(submitWorkReportAction, initialState);
  return (
    <form action={action} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">Submit today&apos;s report</h3>
      <label className="block text-sm font-medium text-slate-700">
        Work summary
        <textarea name="work_summary" required maxLength={5000} rows={3} className={inputClass} />
      </label>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="text-sm font-medium text-slate-700">
          Completed work
          <textarea name="completed_work" maxLength={5000} rows={3} className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Blockers
          <textarea name="blockers" maxLength={3000} rows={3} className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Next-day plan
          <textarea name="next_day_plan" maxLength={3000} rows={3} className={inputClass} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60">
          {pending ? "Submitting..." : "Submit report"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function WorkReportReviewForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reviewWorkReportAction, initialState);
  return (
    <form action={action} className="mt-4 flex flex-col gap-3 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-end">
      <input type="hidden" name="id" value={id} />
      <label className="flex-1 text-xs font-semibold text-slate-600">
        Review notes
        <input name="notes" maxLength={2000} className={inputClass} />
      </label>
      <button type="submit" disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60">
        {pending ? "Saving..." : "Mark reviewed"}
      </button>
      <Message state={state} />
    </form>
  );
}
