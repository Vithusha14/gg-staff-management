"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type { AppRole } from "@/lib/auth/types";
import type { PositionCode } from "@/lib/positions/catalog";
import { getPositionLabel } from "@/lib/positions/catalog";
import { getPortalNavGroups, matchPortalNavItem } from "@/lib/positions/portal-nav";

const SIDEBAR_COLLAPSED_KEY = "gg-sidebar-collapsed";

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    } catch {
      setCollapsed(false);
    }
    setReady(true);
  }, []);

  function toggle() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  return { collapsed, toggle, ready };
}

export function PositionPortalNavigation({
  positionCode,
  role,
  fullName,
}: {
  positionCode: PositionCode;
  role: AppRole;
  fullName: string;
}) {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const { collapsed, toggle, ready } = useSidebarCollapsed();
  const groups = getPortalNavGroups(positionCode, role);
  const matchingItem = matchPortalNavItem(groups, pathname, tab)?.item;

  if (!ready) {
    return (
      <aside className="hidden w-[272px] shrink-0 border-r border-[var(--border)] bg-[var(--bg-surface)] lg:block" />
    );
  }

  return (
    <aside
      className={`hidden shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-surface)] lg:flex ${
        collapsed ? "w-[72px]" : "w-[272px]"
      }`}
    >
      <div className={`border-b border-[var(--border)] ${collapsed ? "p-3" : "p-5"}`}>
        {!collapsed ? (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Global Guidance
            </p>
            <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
              {getPositionLabel(positionCode)}
            </p>
            <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">{fullName}</p>
          </>
        ) : (
          <p className="text-center text-xs font-bold text-[var(--accent)]">GG</p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-4">
        <nav aria-label="Position navigation" className="space-y-6">
          {groups.map((group) => (
            <section key={group.label}>
              {!collapsed ? (
                <h2 className="px-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                  {group.label}
                </h2>
              ) : (
                <div className="mx-auto mb-1 h-px w-8 bg-[var(--border)]" aria-hidden />
              )}
              <ul className="mt-2 space-y-1">
                {group.items.map((item) => {
                  const active = matchingItem?.href === item.href;
                  const Icon = item.icon;
                  return (
                    <li key={`${group.label}-${item.label}-${item.href}`}>
                      <Link
                        href={item.href}
                        title={collapsed ? item.label : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`flex items-center rounded-xl text-sm font-medium transition ${
                          collapsed
                            ? "mx-auto size-10 justify-center"
                            : "gap-3 px-3 py-2.5"
                        } ${
                          active
                            ? "bg-[color-mix(in_srgb,var(--accent)_18%,var(--bg-elevated))] text-[var(--text-primary)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--accent)_45%,var(--border))]"
                            : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <Icon
                          aria-hidden
                          className={`size-[18px] shrink-0 ${
                            active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
                          }`}
                        />
                        {!collapsed ? (
                          <span className="truncate">{item.label}</span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </div>

      <div className="border-t border-[var(--border)] p-3">
        <button
          type="button"
          onClick={toggle}
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4" aria-hidden />
          ) : (
            <>
              <PanelLeftClose className="size-4" aria-hidden />
              Collapse
            </>
          )}
        </button>
      </div>
    </aside>
  );
}

export function PositionMobileNav({
  positionCode,
  role,
}: {
  positionCode: PositionCode;
  role: AppRole;
}) {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const groups = getPortalNavGroups(positionCode, role);
  const items = groups
    .flatMap((g) => g.items)
    .filter((item, index, all) => all.findIndex((x) => x.href === item.href) === index);
  const activeHref = matchPortalNavItem(groups, pathname, tab)?.item.href;
  const [open, setOpen] = useState(false);

  return (
    <div className="border-b border-[var(--border)] lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-11 w-full items-center justify-between px-4 text-sm font-semibold"
      >
        Menu
        {open ? (
          <ChevronLeft className="size-4" aria-hidden />
        ) : (
          <ChevronRight className="size-4" aria-hidden />
        )}
      </button>
      {open ? (
        <ul className="max-h-64 space-y-1 overflow-y-auto px-2 pb-3">
          {items.map((item) => {
            const active = activeHref === item.href;
            return (
              <li key={`${item.label}-${item.href}`}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`block rounded-xl px-3 py-2 text-sm font-medium ${
                    active
                      ? "bg-sky-500/15 text-sky-800 dark:text-sky-200"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
