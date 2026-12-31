"use client";

import { useActionState, useEffect } from "react";
import { Check } from "lucide-react";
import {
  markNotificationReadAction,
  type NotificationActionState,
} from "@/app/notification-actions";

const initialState: NotificationActionState = {};

export function NotificationReadButton({ id }: { id: string }) {
  const [state, formAction, isPending] = useActionState(
    markNotificationReadAction,
    initialState,
  );

  useEffect(() => {
    if (state.status === "success") {
      window.dispatchEvent(new Event("gg-notifications-changed"));
    }
  }, [state.status]);

  return (
    <div className="flex flex-col items-start gap-1">
      <form action={formAction}>
        <input type="hidden" name="id" value={id} />
        <button
          type="submit"
          disabled={isPending}
          aria-busy={isPending}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-3 text-xs font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Check aria-hidden="true" className="size-3.5" />
          {isPending ? "Saving..." : "Mark read"}
        </button>
      </form>
      {state.message ? (
        <p
          role={state.status === "success" ? "status" : "alert"}
          className={
            state.status === "success"
              ? "text-xs text-emerald-700"
              : "text-xs text-red-700"
          }
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
