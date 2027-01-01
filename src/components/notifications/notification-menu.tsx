"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bell, BellOff, Loader2 } from "lucide-react";
import { markNotificationRead } from "@/app/notification-actions";
import { NotificationBadge } from "@/components/notifications/notification-badge";
import { NotificationClearButton } from "@/components/notifications/notification-clear-button";
import type { RecentNotifications } from "@/lib/notifications/recent";

function timeAgo(iso: string, now: number) {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.floor((now - time) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Colombo" });
}

export function NotificationMenu({ userId, initial, href }: { userId: string; initial: number; href: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<(RecentNotifications & { loadedAt: number }) | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch("/api/notifications/recent", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("notifications");
        const next = (await response.json()) as RecentNotifications;
        if (controller.signal.aborted) return;
        setData({ ...next, loadedAt: Date.now() });
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    };
    void load();
    const reload = () => void load();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener("gg-notifications-changed", reload);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      controller.abort();
      window.removeEventListener("gg-notifications-changed", reload);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, attempt]);

  const close = () => setOpen(false);

  const markRead = (id: string, unread: boolean) => {
    if (!unread) return;
    setData((current) => {
      if (!current) return current;
      return {
        ...current,
        unread: Math.max(0, current.unread - 1),
        items: current.items.map((item) => (item.id === id ? { ...item, unread: false } : item)),
      };
    });
    void markNotificationRead(id).then((result) => {
      if (result.status === "success") {
        window.dispatchEvent(new Event("gg-notifications-changed"));
        return;
      }
      setData((current) => {
        if (!current) return current;
        return {
          ...current,
          unread: current.unread + 1,
          items: current.items.map((item) => (item.id === id ? { ...item, unread: true } : item)),
        };
      });
    });
  };

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label="Notifications"
        title="Notifications"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setFailed(false);
          setOpen(!open);
        }}
        className={`relative flex size-9 items-center justify-center rounded-full border transition hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] ${
          open ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--text-primary)]" : "border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)]"
        }`}
      >
        <Bell aria-hidden="true" className="size-4" />
        <NotificationBadge userId={userId} initial={initial} />
      </button>

      {open ? (
        <section
          id={panelId}
          aria-label="Recent notifications"
          className="fixed inset-x-3 top-16 z-30 flex max-h-[min(32rem,calc(100dvh-5rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[22rem]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Notifications</h2>
            {data && data.unread > 0 ? (
              <span className="rounded-full bg-[var(--accent)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">{data.unread} unread</span>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {failed && !data ? (
              <div role="alert" className="px-4 py-8 text-center text-sm text-[var(--text-secondary)]">
                Notifications could not be loaded.
                <button
                  type="button"
                  onClick={() => {
                    setFailed(false);
                    setAttempt((value) => value + 1);
                  }}
                  className="mt-2 block w-full text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : !data ? (
              <div role="status" className="flex justify-center py-10">
                <Loader2 className="size-5 animate-spin text-[var(--accent)]" aria-hidden />
                <span className="sr-only">Loading notifications</span>
              </div>
            ) : data.items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <BellOff className="mx-auto size-6 text-[var(--text-muted)]" aria-hidden />
                <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">You&apos;re all caught up</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">New notifications will appear here.</p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {data.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href ?? href}
                      onClick={() => {
                        markRead(item.id, item.unread);
                        close();
                      }}
                      className={`flex gap-3 px-4 py-3 transition ${
                        item.mention
                          ? item.unread
                            ? "border-l-4 border-l-[var(--success)] bg-[color-mix(in_srgb,var(--success)_18%,var(--bg-card))] hover:bg-[color-mix(in_srgb,var(--success)_26%,var(--bg-card))]"
                            : "border-l-4 border-l-[var(--success)] bg-[color-mix(in_srgb,var(--success)_10%,var(--bg-elevated))] hover:bg-[color-mix(in_srgb,var(--success)_16%,var(--bg-card))]"
                          : item.unread
                            ? "border-l-4 border-l-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_18%,var(--bg-card))] hover:bg-[color-mix(in_srgb,var(--accent)_26%,var(--bg-card))]"
                            : "border-l-4 border-l-transparent bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)]"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${
                          item.mention
                            ? item.unread
                              ? "bg-[var(--success)] text-white"
                              : "bg-[color-mix(in_srgb,var(--success)_16%,var(--bg-card))] text-[var(--success)]"
                            : item.unread
                              ? "bg-[var(--accent)] text-white"
                              : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
                        }`}
                      >
                        <Bell className="size-3.5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`line-clamp-2 text-[13px] leading-5 text-[var(--text-primary)] ${item.unread ? "font-bold" : "font-semibold"}`}>{item.title}</span>
                        {item.body ? <span className="mt-0.5 line-clamp-2 text-xs leading-4 text-[var(--text-secondary)]">{item.body}</span> : null}
                        <span className="mt-1 block text-[11px] text-[var(--text-muted)]">
                          {timeAgo(item.createdAt, data.loadedAt)} · <span className="capitalize">{item.type}</span>
                        </span>
                      </span>
                      {item.unread ? (
                        <span className={`mt-2 size-2 shrink-0 rounded-full ${item.mention ? "bg-[var(--success)]" : "bg-sky-600"}`}>
                          <span className="sr-only">Unread</span>
                        </span>
                      ) : (
                        <span className="sr-only">Read</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3">
            <NotificationClearButton
              disabled={!data || data.items.length === 0}
              onCleared={() => {
                setData((current) => (current ? { ...current, unread: 0, total: 0, items: [] } : current));
              }}
            />
            <Link
              href={href}
              onClick={close}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)] transition hover:underline"
            >
              See more <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
