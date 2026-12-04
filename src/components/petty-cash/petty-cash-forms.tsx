"use client";

import { useActionState } from "react";
import {
  createPettyCashRequestAction,
  reviewPettyCashRequestAction,
  type PettyCashActionState,
} from "@/app/petty-cash-actions";

const initialState: PettyCashActionState = {};
const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

function Message({ state }: { state: PettyCashActionState }) {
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

export function PettyCashRequestForm() {
  const [state, action, pending] = useActionState(createPettyCashRequestAction, initialState);
  return (
    <form action={action} encType="multipart/form-data" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">Submit a claim</h3>
      <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
        <label className="text-sm font-medium text-slate-700">
          Amount (LKR)
          <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Description
          <input name="description" required maxLength={1000} className={inputClass} />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Receipt (optional; PDF, JPEG, PNG or WebP, up to 10 MB)
        <input name="receipt" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-50 file:px-3 file:py-2 file:font-semibold file:text-sky-800 hover:file:bg-sky-100" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60">
          {pending ? "Submitting..." : "Submit claim"}
        </button>
        <Message state={state} />
      </div>
      <p className="text-xs text-slate-500">Receipts are stored in the private Supabase bucket and are not publicly accessible.</p>
    </form>
  );
}

export function PettyCashReviewForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reviewPettyCashRequestAction, initialState);
  return (
    <form action={action} className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="id" value={id} />
      <label className="text-xs font-semibold text-slate-600">
        Decision
        <select name="status" defaultValue="approved" className={inputClass}>
          <option value="approved">Approve</option>
          <option value="rejected">Reject</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Review note
        <input name="note" maxLength={2000} className={inputClass} />
      </label>
      <button type="submit" disabled={pending} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60">
        {pending ? "Saving..." : "Save review"}
      </button>
      <div className="sm:col-span-3"><Message state={state} /></div>
    </form>
  );
}
