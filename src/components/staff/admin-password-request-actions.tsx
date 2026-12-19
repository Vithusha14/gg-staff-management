"use client";

import { useActionState } from "react";
import { resetStaffTemporaryPasswordAction } from "@/app/staff-actions";
import {
  rejectPasswordChangeRequestAction,
  type PasswordRequestState,
} from "@/app/password-request-actions";
import type { StaffFormState } from "@/lib/staff/types";

const requestInitial: PasswordRequestState = {};
const passwordInitial: StaffFormState = {};

export function AdminPasswordRequestActions({
  requestId,
  employeeId,
}: {
  requestId: string;
  employeeId: string;
}) {
  const [rejectState, rejectAction, rejectPending] = useActionState(rejectPasswordChangeRequestAction, requestInitial);
  const [passwordState, passwordAction, passwordPending] = useActionState(resetStaffTemporaryPasswordAction, passwordInitial);

  return (
    <div className="mt-4 space-y-3">
      <form action={passwordAction} className="space-y-2">
        <input type="hidden" name="id" value={employeeId} />
        <label className="block text-sm font-semibold text-[var(--text-primary)]">
          New password
          <input
            name="password"
            type="text"
            required
            minLength={12}
            maxLength={72}
            autoComplete="off"
            placeholder="Min 12 chars, upper, lower, number"
            className="mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
          />
        </label>
        <button
          type="submit"
          disabled={passwordPending}
          className="h-10 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60"
        >
          {passwordPending ? "Updating..." : "Approve and set password"}
        </button>
      </form>
      {passwordState.message ? (
        <p className={`text-sm ${passwordState.status === "success" ? "text-emerald-800" : "text-rose-700"}`}>{passwordState.message}</p>
      ) : null}
      {passwordState.temporaryPassword ? (
        <code className="block break-all rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-sm text-slate-900">
          {passwordState.temporaryPassword}
        </code>
      ) : null}

      <form action={rejectAction}>
        <input type="hidden" name="id" value={requestId} />
        <button
          type="submit"
          disabled={rejectPending}
          className="h-10 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-60"
        >
          {rejectPending ? "Rejecting..." : "Reject request"}
        </button>
      </form>
      {rejectState.message ? (
        <p className={`text-sm ${rejectState.status === "success" ? "text-emerald-800" : "text-rose-700"}`}>{rejectState.message}</p>
      ) : null}
    </div>
  );
}
