"use client";

import { useEffect, useState } from "react";
import { isMissingClearedAt } from "@/lib/notifications/query";
import { createClient } from "@/lib/supabase/client";

async function loadUnreadCount(userId: string) {
  const supabase = createClient();
  const filtered = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null)
    .is("cleared_at", null);
  if (!filtered.error) return filtered.count ?? 0;
  if (!isMissingClearedAt(filtered.error)) return null;
  const fallback = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (fallback.error) return null;
  return fallback.count ?? 0;
}

export function NotificationBadge({ userId, initial }: { userId: string; initial: number }) {
  const [live, setLive] = useState<{ base: number; count: number } | null>(null);
  const unread = live && live.base === initial ? live.count : initial;

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const count = await loadUnreadCount(userId);
      if (!stopped && count !== null) setLive({ base: initial, count });
    };
    const timer = window.setInterval(() => void check(), 10000);
    const wake = () => void check();
    window.addEventListener("focus", wake);
    window.addEventListener("gg-notifications-changed", wake);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", wake);
      window.removeEventListener("gg-notifications-changed", wake);
    };
  }, [userId, initial]);

  if (unread <= 0) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
      {unread > 99 ? "99+" : unread}
    </span>
  );
}
