"use client";

import { useActionState, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Globe2,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { loginAction } from "@/app/auth-actions";
import type { LoginActionState } from "@/lib/auth/types";

type LoginFormProps = {
  initialMessage?: string;
};

const initialState: LoginActionState = {};

export function LoginForm({ initialMessage }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const [helpMessage, setHelpMessage] = useState<string | null>(null);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#0b1830] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_12%_12%,rgba(37,148,195,0.28),transparent_35%),radial-gradient(ellipse_at_95%_95%,rgba(39,135,190,0.3),transparent_33%)]"
      />

      <div className="relative mx-auto grid min-h-screen w-full max-w-7xl items-center gap-8 px-4 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_460px] lg:gap-16 lg:px-12 lg:py-12">
        <section className="mx-auto w-full max-w-xl lg:mx-0">
          <div className="inline-flex items-center gap-4 rounded-2xl bg-white px-5 py-4 text-slate-800 shadow-xl shadow-black/10 sm:px-7 sm:py-5">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600">
              <Globe2 aria-hidden="true" className="size-8" />
            </span>
            <span>
              <span className="block text-lg font-extrabold tracking-wide text-sky-700 sm:text-xl">
                GLOBAL GUIDANCE
              </span>
              <span className="block text-xs font-medium tracking-[0.16em] text-slate-500 sm:text-sm">
                STAFF MANAGEMENT
              </span>
            </span>
          </div>

          <h1 className="mt-8 max-w-xl text-3xl font-bold leading-tight tracking-tight sm:mt-10 sm:text-4xl lg:text-5xl">
            Your team&apos;s work,
            <span className="text-sky-400"> moving forward.</span>
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-300 sm:text-lg">
            Sign in to your secure Global Guidance workspace for staff, HR, and
            administration.
          </p>

          <div className="mt-8 hidden items-center gap-3 text-sm text-slate-300 sm:flex">
            <ShieldCheck aria-hidden="true" className="size-5 text-sky-400" />
            <span>Authorized team members only</span>
          </div>
        </section>

        <section
          aria-labelledby="login-heading"
          className="mx-auto w-full max-w-xl rounded-3xl border border-white/60 bg-white p-6 text-slate-900 shadow-2xl shadow-black/20 sm:p-9 lg:max-w-none lg:p-10"
        >
          <div className="mb-8 text-center">
            <h2
              id="login-heading"
              className="text-2xl font-bold tracking-tight text-slate-800 sm:text-3xl"
            >
              Welcome back
            </h2>
            <p className="mt-2 text-sm text-slate-500 sm:text-base">
              Sign in to your staff portal account
            </p>
          </div>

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

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label
                  htmlFor="password"
                  className="block text-xs font-bold uppercase tracking-[0.12em] text-slate-600"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setHelpMessage(
                      "Password recovery is not available here yet. Please contact your administrator.",
                    )
                  }
                  className="text-xs font-semibold text-sky-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <LockKeyhole
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  aria-invalid={Boolean(state.fieldErrors?.password)}
                  aria-describedby={
                    state.fieldErrors?.password ? "password-error" : undefined
                  }
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pl-12 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600"
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="size-5" />
                  ) : (
                    <Eye aria-hidden="true" className="size-5" />
                  )}
                </button>
              </div>
              {state.fieldErrors?.password ? (
                <p id="password-error" className="mt-2 text-sm text-red-600">
                  {state.fieldErrors.password}
                </p>
              ) : null}
            </div>

            {initialMessage || state.message ? (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800"
              >
                {state.message ?? initialMessage}
              </p>
            ) : null}

            {helpMessage ? (
              <p
                role="status"
                className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-5 text-sky-900"
              >
                {helpMessage}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isPending}
              aria-busy={isPending}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-sky-700 px-5 text-sm font-bold text-white shadow-lg shadow-sky-700/20 transition hover:from-sky-600 hover:to-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isPending ? (
                <>
                  <span
                    aria-hidden="true"
                    className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                  Signing in...
                </>
              ) : (
                <>
                  Sign in to portal
                  <ArrowRight aria-hidden="true" className="size-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-7 border-t border-slate-100 pt-5 text-center text-xs leading-5 text-slate-500">
            Access is limited to authorized Global Guidance team members.
          </p>
        </section>
      </div>
    </main>
  );
}
