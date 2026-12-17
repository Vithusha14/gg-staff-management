"use client";

import { useActionState, useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { resetStaffTemporaryPasswordAction } from "@/app/staff-actions";
import type { StaffFormState } from "@/lib/staff/types";

const initialState: StaffFormState = {};

export function StaffPasswordResetForm({
  staffId,
  username,
}: {
  staffId: string;
  username?: string | null;
}) {
  const [state, action, pending] = useActionState(
    resetStaffTemporaryPasswordAction,
    initialState,
  );
  const [copied, setCopied] = useState(false);

  async function copyTemp() {
    if (!state.temporaryPassword) return;
    const text = username
      ? `Username: ${username}\nTemporary password: ${state.temporaryPassword}`
      : state.temporaryPassword;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h3 className="text-sm font-bold text-slate-900">Set a new password</h3>
      <p className="mt-1 text-sm text-slate-600">
        The password they use now is stored encrypted, so it cannot be shown. Set a new one and share it with them.
      </p>
      <p className="mt-1 text-sm text-slate-600">
        Existing passwords are never shown. Setting a temporary password forces a change at next
        login.
      </p>
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="id" value={staffId} />
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            New temporary password (optional — leave blank to auto-generate)
          </span>
          <input
            name="temporary_password"
            type="text"
            minLength={12}
            maxLength={72}
            autoComplete="off"
            placeholder="Min 12 chars with upper, lower, number"
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60"
        >
          <KeyRound className="size-4" aria-hidden />
          {pending ? "Resetting…" : "Reset password"}
        </button>
        {state.message ? (
          <p
            className={`text-sm ${state.status === "success" ? "text-emerald-800" : "text-rose-700"}`}
          >
            {state.message}
          </p>
        ) : null}
        {state.temporaryPassword ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
            <code className="block break-all font-mono text-sm text-slate-900">
              {state.temporaryPassword}
            </code>
            <button
              type="button"
              onClick={copyTemp}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950 hover:underline"
            >
              <Copy className="size-3.5" aria-hidden />
              {copied ? "Copied" : "Copy credentials"}
            </button>
          </div>
        ) : null}
      </form>
    </section>
  );
}
