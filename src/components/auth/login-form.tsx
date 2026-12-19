"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from "lucide-react";
import { loginAction } from "@/app/auth-actions";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import type { AppRole, LoginActionState } from "@/lib/auth/types";

type LoginFormProps = {
  initialMessage?: string;
};

const initialState: LoginActionState = {};

const roleLabels: Record<AppRole, string> = {
  staff: "Staff",
  hr_manager: "HR Manager",
  admin: "Admin",
  student: "Student",
};
const loginRoles: AppRole[] = ["staff", "hr_manager", "admin", "student"];

export function LoginForm({ initialMessage }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRole, setSelectedRole] = useState<AppRole>("staff");

  return (
    <AuthPageShell
      title="Welcome back"
      description="Sign in to your Global Guidance portal account"
      footer="Access is limited to authorized Global Guidance accounts."
    >
      <form action={formAction} className="space-y-5" noValidate>
        <fieldset aria-describedby={state.fieldErrors?.role ? "role-error" : undefined}>
          <legend className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-slate-600">
            Sign in as
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {loginRoles.map((role) => (
              <label key={role} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="role"
                  value={role}
                  defaultChecked={role === "staff"}
                  onChange={() => setSelectedRole(role)}
                  aria-invalid={Boolean(state.fieldErrors?.role)}
                  className="peer sr-only"
                />
                <span className="flex min-h-10 items-center justify-center rounded-lg border border-slate-200 px-2 text-center text-xs font-semibold text-slate-600 transition peer-checked:border-indigo-500 peer-checked:bg-indigo-50 peer-checked:text-indigo-800 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-indigo-600">
                  {roleLabels[role]}
                </span>
              </label>
            ))}
          </div>
          {state.fieldErrors?.role ? (
            <p id="role-error" className="mt-2 text-sm text-red-600">
              {state.fieldErrors.role}
            </p>
          ) : null}
        </fieldset>

        <div>
          <label
            htmlFor="email"
            className="mb-2 block text-xs font-bold uppercase tracking-[0.12em] text-slate-600"
          >
            Username or email
          </label>
          <div className="relative">
            <UserRound
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
            />
            <input
              id="email"
              name="email"
              type="text"
              autoComplete="username"
              required
              maxLength={254}
              aria-invalid={Boolean(state.fieldErrors?.email)}
              aria-describedby={state.fieldErrors?.email ? "email-error" : "email-hint"}
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pl-12 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100"
              placeholder="username or you@globalguidance.lk"
            />
          </div>
          <p id="email-hint" className="mt-1.5 text-xs text-slate-500">
            Staff and HR: use the username from Admin. Students: use your email.
          </p>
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
            {selectedRole === "student" ? (
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-sky-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                Forgot password?
              </Link>
            ) : (
              <span className="text-xs font-medium text-slate-500">Password managed by Admin</span>
            )}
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

        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            name="remember_me"
            className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Remember me
        </label>

        {initialMessage || state.message ? (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800"
          >
            {state.message ?? initialMessage}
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

        <p className="text-center text-sm text-slate-600">
          New student?{" "}
          <Link
            href="/signup"
            className="font-semibold text-sky-700 underline-offset-4 hover:underline"
          >
            Create a Student account
          </Link>
        </p>
      </form>
    </AuthPageShell>
  );
}
