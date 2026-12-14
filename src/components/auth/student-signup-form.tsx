"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { studentSignupAction } from "@/app/auth-actions";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import type { StudentSignupActionState } from "@/lib/auth/types";

const initialState: StudentSignupActionState = {};

export function StudentSignupForm() {
  const [state, formAction, isPending] = useActionState(studentSignupAction, initialState);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <AuthPageShell
      title="Student sign up"
      description="Create your Student Portal account. Your details become a lead for Global Guidance Staff, HR, and Admin."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-sky-300 underline-offset-4 hover:underline">
            Sign in as Student
          </Link>
        </>
      }
    >
      <form action={formAction} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="first_name" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
              First name
            </label>
            <input
              id="first_name"
              name="first_name"
              required
              maxLength={80}
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
            />
            {state.fieldErrors?.first_name ? (
              <p className="mt-1 text-sm text-red-600">{state.fieldErrors.first_name}</p>
            ) : null}
          </div>
          <div>
            <label htmlFor="last_name" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
              Last name
            </label>
            <input
              id="last_name"
              name="last_name"
              required
              maxLength={80}
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
            />
            {state.fieldErrors?.last_name ? (
              <p className="mt-1 text-sm text-red-600">{state.fieldErrors.last_name}</p>
            ) : null}
          </div>
        </div>

        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
            Email
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              id="email"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              placeholder="you@email.com"
            />
          </div>
          {state.fieldErrors?.email ? (
            <p className="mt-1 text-sm text-red-600">{state.fieldErrors.email}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="phone" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
            Phone
          </label>
          <input
            id="phone"
            name="phone"
            maxLength={40}
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
            placeholder="+94…"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="destination" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
              Preferred country
            </label>
            <input
              id="destination"
              name="destination"
              maxLength={120}
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              placeholder="United Kingdom"
            />
          </div>
          <div>
            <label htmlFor="course_interest" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
              Course interest
            </label>
            <input
              id="course_interest"
              name="course_interest"
              maxLength={200}
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              placeholder="Business / Engineering…"
            />
          </div>
        </div>

        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
            Password
          </label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="new-password"
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-12 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {state.fieldErrors?.password ? (
            <p className="mt-1 text-sm text-red-600">{state.fieldErrors.password}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="confirm_password" className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
            Confirm password
          </label>
          <input
            id="confirm_password"
            name="confirm_password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="new-password"
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
          />
          {state.fieldErrors?.confirm_password ? (
            <p className="mt-1 text-sm text-red-600">{state.fieldErrors.confirm_password}</p>
          ) : null}
        </div>

        {state.message ? (
          <p
            role={state.status === "success" ? "status" : "alert"}
            className={`rounded-xl border px-4 py-3 text-sm ${
              state.status === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {state.message}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={isPending}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-sky-700 px-5 text-sm font-bold text-white shadow-lg shadow-sky-700/20 disabled:opacity-70"
        >
          {isPending ? (
            "Creating account…"
          ) : (
            <>
              <UserRound className="size-4" />
              Create student account
              <ArrowRight className="size-4" />
            </>
          )}
        </button>
      </form>
    </AuthPageShell>
  );
}
