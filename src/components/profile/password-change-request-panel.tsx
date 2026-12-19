"use client";

import { useActionState } from "react";
import { KeyRound } from "lucide-react";
import {
  submitPasswordChangeRequestAction,
  type PasswordRequestState,
} from "@/app/password-request-actions";

const initialState: PasswordRequestState = {};

export function PasswordChangeRequestPanel({
  latestStatus,
  requestedAt,
}: {
  latestStatus: "pending" | "approved" | "rejected" | null;
  requestedAt: string | null;
}) {
  const [state, action, pending] = useActionState(submitPasswordChangeRequestAction, initialState);
  const statusLabel =
    latestStatus === "pending" ? "Pending" : latestStatus === "approved" ? "Approved" : latestStatus === "rejected" ? "Rejected" : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-800">
          <KeyRound aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h3 className="font-bold text-slate-900">Request password change</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Your login password is managed by Admin. Ask Admin for a new password. Do not enter a new password here.
          </p>
        </div>
      </div>

      {statusLabel ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-800">
          Latest request: <strong>{statusLabel}</strong>
          {requestedAt ? ` · ${new Date(requestedAt).toLocaleString()}` : ""}
        </p>
      ) : null}

      {latestStatus === "pending" ? (
        <p className="mt-3 text-sm text-slate-600">Admin will review this request. You can keep using your current password until Admin gives you a new one.</p>
      ) : (
        <form action={action} className="mt-4 space-y-3">
          <label className="block text-sm font-semibold text-slate-700">
            Reason (optional)
            <textarea
              name="reason"
              maxLength={500}
              rows={3}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              placeholder="Optional note for Admin"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="h-11 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60"
          >
            {pending ? "Sending..." : "Request Password Change"}
          </button>
        </form>
      )}

      {state.message ? (
        <p role={state.status === "success" ? "status" : "alert"} className={`mt-3 text-sm ${state.status === "success" ? "text-emerald-700" : "text-red-700"}`}>
          {state.message}
        </p>
      ) : null}
    </section>
  );
}
