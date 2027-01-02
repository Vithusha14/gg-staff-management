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
      window.dispatchEvent(new Event("gg-notifications-changed"));
      onCleared?.();
    });
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={disabled || pending}
        onClick={clear}
        className={className ?? "inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-rose-700 disabled:opacity-50"}
      >
        <Trash2 className="size-3.5" aria-hidden />
        {pending ? "Clearing…" : "Clear all"}
      </button>
      {error ? <p role="alert" className="text-[11px] text-rose-700">{error}</p> : null}
    </div>
  );
}
