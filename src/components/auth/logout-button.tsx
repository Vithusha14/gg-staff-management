"use client";

import { useActionState } from "react";
import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/auth-actions";
import type { LogoutActionState } from "@/lib/auth/types";

const initialState: LogoutActionState = {};

export function LogoutButton() {
  const [state, formAction, isPending] = useActionState(logoutAction, initialState);

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <button
          type="submit"
          disabled={isPending}
          aria-busy={isPending}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <LogOut aria-hidden="true" className="size-4" />
          {isPending ? "Signing out..." : "Sign out"}
        </button>
      </form>
      {state.message ? (
        <p role="alert" className="max-w-52 text-right text-xs text-red-700">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
