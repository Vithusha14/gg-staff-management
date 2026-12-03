"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { updatePasswordAction } from "@/app/password-actions";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import type { PasswordActionState } from "@/lib/auth/types";

type ResetPasswordFormProps = {
  linkStatus: "ready" | "invalid" | "verification-error";
};

const initialState: PasswordActionState = {};

export function ResetPasswordForm({ linkStatus }: ResetPasswordFormProps) {
  const [state, formAction, isPending] = useActionState(
    updatePasswordAction,
    initialState,
  );
  const [showPasswords, setShowPasswords] = useState(false);

  if (linkStatus !== "ready") {
    const message =
      linkStatus === "invalid"
        ? "This recovery link is invalid or expired. Request a new link to continue."
        : "We couldn't verify the recovery session. Please try again or request a new link.";

    return (
      <AuthPageShell
        title="Reset password"
        description="A valid recovery session is required to set a new password."
        footer={
          <Link
            href="/login"
            className="font-semibold text-sky-700 underline-offset-4 hover:underline"
          >
            Return to sign in
          </Link>
        }
      >
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800"
        >
          {message}
        </p>
        <Link
          href="/forgot-password"
          className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-sky-700 px-5 text-sm font-bold text-white shadow-lg shadow-sky-700/20 transition hover:from-sky-600 hover:to-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
        >
          Request another recovery link
        </Link>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      title="Choose a new password"
      description="Use at least 8 characters, then confirm your new password."
      footer="Your password is updated securely through Supabase Authentication."
    >
      <form action={formAction} className="space-y-5" noValidate>
        {(["password", "confirmPassword"] as const).map((field) => {
          const label =
            field === "password" ? "New password" : "Confirm new password";
          const error = state.fieldErrors?.[field];

          return (
            <div key={field}>
              <label
                htmlFor={field}
                className="mb-2 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600"
              >
                {label}
              </label>
              <div className="relative">
                <LockKeyhole
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
                />
                <input
                  id={field}
                  name={field}
                  type={showPasswords ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={72}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `${field}-error` : undefined}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pl-12 pr-12 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                />
                {field === "password" ? (
                  <button
                    type="button"
                    onClick={() => setShowPasswords((shown) => !shown)}
                    aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                    aria-pressed={showPasswords}
                    className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600"
                  >
                    {showPasswords ? (
                      <EyeOff aria-hidden="true" className="size-5" />
                    ) : (
                      <Eye aria-hidden="true" className="size-5" />
                    )}
                  </button>
                ) : null}
              </div>
              {error ? (
                <p id={`${field}-error`} className="mt-2 text-sm text-red-600">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}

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
          {isPending ? "Updating password..." : "Update password"}
          {!isPending ? <ArrowRight aria-hidden="true" className="size-4" /> : null}
        </button>
      </form>
    </AuthPageShell>
  );
}
