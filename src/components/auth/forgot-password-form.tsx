"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowRight, Mail } from "lucide-react";
import { requestPasswordRecoveryAction } from "@/app/password-actions";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import type { PasswordActionState } from "@/lib/auth/types";

const initialState: PasswordActionState = {};

export function ForgotPasswordForm() {
  const [state, formAction, isPending] = useActionState(
    requestPasswordRecoveryAction,
    initialState,
  );

  return (
    <AuthPageShell
      title="Forgot password?"
      description="Student accounts can request a recovery link. Employee passwords are managed by Admin."
      footer={
        <Link
          href="/login"
          className="font-semibold text-sky-700 underline-offset-4 hover:underline"
        >
          Return to sign in
        </Link>
      }
    >
      <form action={formAction} className="space-y-5" noValidate>
        <div>
          <label
            htmlFor="email"
            className="mb-2 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600"
          >
            Email address
          </label>
          <div className="relative">
            <Mail
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
            />
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              aria-invalid={Boolean(state.fieldErrors?.email)}
              aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pl-12 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              placeholder="you@globalguidance.lk"
            />
          </div>
          {state.fieldErrors?.email ? (
            <p id="email-error" className="mt-2 text-sm text-red-600">
              {state.fieldErrors.email}
            </p>
          ) : null}
        </div>

        {state.message ? (
          <p
            role={state.status === "success" ? "status" : "alert"}
            className={
              state.status === "success"
                ? "rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-5 text-sky-900"
                : "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800"
            }
          >
            {state.message}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={isPending}
          aria-busy={isPending}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-sky-700 px-5 text-sm font-bold text-white shadow-lg shadow-sky-700/20 transition hover:from-sky-600 hover:to-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isPending ? "Sending recovery link..." : "Send recovery link"}
          {!isPending ? <ArrowRight aria-hidden="true" className="size-4" /> : null}
        </button>
      </form>
    </AuthPageShell>
  );
}
