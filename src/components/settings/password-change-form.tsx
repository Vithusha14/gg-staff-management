"use client";

import { useActionState } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useState } from "react";
import { updatePasswordAction } from "@/app/password-actions";
import type { PasswordActionState } from "@/lib/auth/types";

const initialState: PasswordActionState = {};

export function PasswordChangeForm() {
  const [state, action, pending] = useActionState(updatePasswordAction, initialState);
  const [showPasswords, setShowPasswords] = useState(false);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-800">
          <KeyRound aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h3 className="font-bold text-slate-900">Change password</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">Your password is updated through Supabase Auth. You will be signed out after the change.</p>
        </div>
      </div>
      <form action={action} className="mt-5 grid gap-4 sm:grid-cols-2" noValidate>
        <label className="text-sm font-semibold text-slate-700">
          New password
          <div className="relative">
            <input name="password" type={showPasswords ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={72} required className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 pr-12 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100" />
            <button type="button" onClick={() => setShowPasswords((value) => !value)} aria-label={showPasswords ? "Hide passwords" : "Show passwords"} className="absolute right-2 top-2.5 rounded-lg p-2 text-slate-500 hover:bg-slate-100">
              {showPasswords ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
            </button>
          </div>
          {state.fieldErrors?.password ? <span className="mt-1 block text-xs text-red-700">{state.fieldErrors.password}</span> : null}
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Confirm new password
          <input name="confirmPassword" type={showPasswords ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={72} required className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100" />
          {state.fieldErrors?.confirmPassword ? <span className="mt-1 block text-xs text-red-700">{state.fieldErrors.confirmPassword}</span> : null}
        </label>
        {state.message ? (
          <p role={state.status === "success" ? "status" : "alert"} className={`sm:col-span-2 text-sm ${state.status === "success" ? "text-emerald-700" : "text-red-700"}`}>{state.message}</p>
        ) : null}
        <div className="sm:col-span-2">
          <button type="submit" disabled={pending} className="h-11 rounded-xl bg-sky-800 px-5 text-sm font-bold text-white hover:bg-sky-900 disabled:opacity-60">
            {pending ? "Updating..." : "Update password"}
          </button>
        </div>
      </form>
    </section>
  );
}
