"use client";

import { useActionState } from "react";
import { LockKeyhole } from "lucide-react";
import { updateTemporaryPasswordAction } from "@/app/password-actions";
import type { PasswordActionState } from "@/lib/auth/types";

const initialState: PasswordActionState = {};

export function FirstLoginPasswordForm() {
  const [state, formAction, pending] = useActionState(
    updateTemporaryPasswordAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <label className="block">
        <span className="mb-2 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">New password</span>
        <span className="relative block">
          <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={72}
            aria-invalid={Boolean(state.fieldErrors?.password)}
            aria-describedby={state.fieldErrors?.password ? "first-password-error" : "first-password-hint"}
            className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pl-12 pr-4 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
          />
        </span>
        <span id="first-password-hint" className="mt-1.5 block text-xs text-slate-500">
          Use 12–72 characters with upper, lower, and a number.
        </span>
        {state.fieldErrors?.password ? <span id="first-password-error" className="mt-1.5 block text-sm text-red-600">{state.fieldErrors.password}</span> : null}
      </label>

      <label className="block">
        <span className="mb-2 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">Confirm new password</span>
        <input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={72}
          aria-invalid={Boolean(state.fieldErrors?.confirmPassword)}
          aria-describedby={state.fieldErrors?.confirmPassword ? "first-confirm-error" : undefined}
          className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
        />
        {state.fieldErrors?.confirmPassword ? <span id="first-confirm-error" className="mt-1.5 block text-sm text-red-600">{state.fieldErrors.confirmPassword}</span> : null}
      </label>

      {state.message ? (
        <p role={state.status === "success" ? "status" : "alert"} className={`rounded-xl border px-4 py-3 text-sm ${state.status === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800"}`}>
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-sky-700 px-5 text-sm font-bold text-white shadow-lg shadow-sky-700/20 transition hover:from-sky-600 hover:to-sky-800 disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Updating password..." : "Set new password"}
      </button>
    </form>
  );
}
