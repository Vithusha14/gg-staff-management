"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";

type ConfirmOptions = {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  icon: LucideIcon;
  danger?: boolean;
};

/** In-app replacement for window.confirm. */
export function useMailConfirm() {
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })), []);

  const dialog = pending ? (
    <ConfirmDialog
      {...pending}
      onAnswer={(ok) => {
        pending.resolve(ok);
        setPending(null);
      }}
    />
  ) : null;
  return [confirm, dialog] as const;
}

function ConfirmDialog({ title, message, confirmLabel, cancelLabel = "Cancel", icon: Icon, danger, onAnswer }: ConfirmOptions & { onAnswer: (ok: boolean) => void }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => previous?.focus?.();
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onAnswer(false);
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          onAnswer(false);
        }
        if (event.key !== "Tab") return;
        const buttons = Array.from(box.current?.querySelectorAll("button") ?? []);
        const next = buttons.indexOf(document.activeElement as HTMLButtonElement) + (event.shiftKey ? -1 : 1);
        event.preventDefault();
        buttons[(next + buttons.length) % buttons.length]?.focus();
      }}
    >
      <div
        ref={box}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-message`}
        className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 text-center shadow-2xl"
      >
        <span className={`mx-auto flex size-12 items-center justify-center rounded-full ${danger ? "bg-rose-500/12 text-rose-600 dark:text-rose-400" : "bg-[var(--accent)]/12 text-[var(--accent)]"}`}>
          <Icon className="size-5" aria-hidden />
        </span>
        <h3 id={`${id}-title`} className="mt-4 text-base font-bold text-[var(--text-primary)]">{title}</h3>
        <p id={`${id}-message`} className="mt-1.5 break-words text-sm leading-5 text-[var(--text-secondary)]">{message}</p>
        <div className="mt-6 grid grid-cols-2 gap-2">
          <button ref={cancel} type="button" onClick={() => onAnswer(false)} className="h-10 rounded-xl px-2 border border-[var(--border)] text-sm font-semibold text-[var(--text-primary)] outline-none hover:bg-[var(--bg-elevated)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
            {cancelLabel}
          </button>
          <button type="button" onClick={() => onAnswer(true)} className={`h-10 rounded-xl px-2 text-sm font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-card)] ${danger ? "bg-rose-600 focus-visible:ring-rose-500" : "bg-[var(--accent)] focus-visible:ring-[var(--accent)]"}`}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
