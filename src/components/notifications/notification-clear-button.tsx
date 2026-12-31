"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { clearAllNotifications } from "@/app/notification-actions";

export function NotificationClearButton({
  disabled,
  className,
  onCleared,
}: {
  disabled?: boolean;
  className?: string;
  onCleared?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const clear = () => {
    setError(null);
    startTransition(async () => {
      const result = await clearAllNotifications();
      if (result.status === "error") {
        setError(result.message ?? "Notifications could not be cleared.");
        return;
      }
      setConfirming(false);
      window.dispatchEvent(new Event("gg-notifications-changed"));
      onCleared?.();
    });
  };

  if (confirming) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={clear}
            className="text-xs font-semibold text-rose-700 hover:underline disabled:opacity-60"
          >
            {pending ? "Clearing…" : "Confirm clear"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setConfirming(false);
              setError(null);
            }}
            className="text-xs font-semibold text-[var(--text-muted)] hover:underline disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
        {error ? <p role="alert" className="text-[11px] text-rose-700">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={disabled || pending}
        onClick={() => setConfirming(true)}
        className={className ?? "inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-rose-700 disabled:opacity-50"}
      >
        <Trash2 className="size-3.5" aria-hidden />
        Clear all
      </button>
      {error ? <p role="alert" className="text-[11px] text-rose-700">{error}</p> : null}
    </div>
  );
}
