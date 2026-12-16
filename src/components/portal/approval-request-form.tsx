"use client";

import { useActionState } from "react";
import {
  createApprovalRequestAction,
  type ApprovalRequestState,
} from "@/app/approval-request-actions";

const initial: ApprovalRequestState = {};
const input =
  "h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500";

export function ApprovalRequestForm() {
  const [state, action, pending] = useActionState(createApprovalRequestAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Request CEO approval</h3>
      <input name="title" required placeholder="What needs approval?" className={input} />
      <div className="grid gap-3 sm:grid-cols-3">
        <select name="request_type" defaultValue="expense" className={input} aria-label="Request type">
          <option value="discount">Discount</option>
          <option value="refund">Refund</option>
          <option value="expense">Expense</option>
          <option value="other">Other</option>
        </select>
        <input type="number" name="amount" min={0} step="0.01" placeholder="Amount" className={input} />
        <input name="currency" defaultValue="LKR" className={input} aria-label="Currency" />
      </div>
      <textarea
        name="notes"
        rows={3}
        placeholder="Justification"
        className={`${input} h-auto py-2`}
      />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send request"}
      </button>
      {state.message ? (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={`text-sm font-medium ${state.status === "error" ? "text-rose-700" : "text-emerald-700"}`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
