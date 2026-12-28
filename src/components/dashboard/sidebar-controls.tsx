"use client";

import { useActionState } from "react";
import { LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { logoutAction } from "@/app/auth-actions";
import { BrandLogo, BrandMark } from "@/components/brand/brand-logo";
import type { LogoutActionState } from "@/lib/auth/types";

const initialState: LogoutActionState = {};

export function SidebarToggleButton({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={collapsed}
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
    >
      {collapsed ? (
        <PanelLeftOpen className="size-4" aria-hidden />
      ) : (
        <PanelLeftClose className="size-4" aria-hidden />
      )}
      <span className="sr-only">{collapsed ? "Expand" : "Collapse"}</span>
    </button>
  );
}

export function SidebarHeader({
  collapsed,
  onToggle,
  title,
  subtitle,
}: {
  collapsed: boolean;
  onToggle: () => void;
  title: string;
  subtitle?: string;
}) {
  if (collapsed) {
    return (
      <div className="flex shrink-0 flex-col items-center gap-3 border-b border-[var(--border)] px-2 py-4">
        <BrandMark />
        <SidebarToggleButton collapsed onToggle={onToggle} />
      </div>
    );
  }

  return (
    <div className="flex shrink-0 flex-col gap-5 border-b border-[var(--border)] px-4 pb-4 pt-5">
      <div className="relative">
        <BrandLogo className="mx-auto w-full max-w-[220px]" sizes="220px" eager />
        <div className="absolute -right-1 -top-2">
          <SidebarToggleButton collapsed={false} onToggle={onToggle} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--border)] border-l-[3px] border-l-[var(--accent)] bg-[var(--bg-card)] px-3 py-2.5">
        <p className="text-[13px] font-semibold leading-snug text-[var(--text-primary)]">{title}</p>
        {subtitle ? (
          <p className="truncate text-xs leading-4 text-[var(--text-muted)]" title={subtitle}>
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function SidebarLogout({ collapsed = false }: { collapsed?: boolean }) {
  const [state, formAction, isPending] = useActionState(logoutAction, initialState);
  const label = isPending ? "Logging out..." : "Logout";

  return (
    <div className="shrink-0 border-t border-[var(--border)] p-3">
      <form action={formAction}>
        <button
          type="submit"
          disabled={isPending}
          aria-busy={isPending}
          aria-label={label}
          title={collapsed ? label : undefined}
          className={`flex items-center rounded-xl border border-[var(--border)] bg-[var(--bg-card)] text-sm font-semibold text-[var(--text-secondary)] transition hover:border-[var(--danger)] hover:text-[var(--danger)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60 ${
            collapsed ? "mx-auto size-10 justify-center" : "h-10 w-full gap-3 px-3"
          }`}
        >
          <LogOut aria-hidden="true" className="size-[18px] shrink-0" />
          {!collapsed ? <span>{label}</span> : null}
        </button>
      </form>
      {state.message ? (
        <p role="alert" className="mt-2 break-words text-xs text-[var(--danger)]">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
