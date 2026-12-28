"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ConnectCall } from "@/lib/connect/types";
import { liveTopic } from "@/lib/connect/incoming-calls";
import { forgetCall, rememberCall, rememberedCall } from "@/lib/connect/call-session";

/** Finds the live call this user has joined, from the database. */
export async function findOngoingCall(userId: string): Promise<ConnectCall | null | undefined> {
  const supabase = createClient();
  const { data: rows, error } = await supabase
    .from("chat_call_participants")
    .select("call_id")
    .eq("user_id", userId)
    .eq("state", "joined");
  if (error) return undefined;
  const ids = (rows ?? []).map((row) => String(row.call_id));
  if (!ids.length) return null;
  const { data: row, error: callError } = await supabase
    .from("chat_calls")
    .select("id, channel_id, kind, status, started_by, started_at, ended_at, created_at")
    .in("id", ids)
    .in("status", ["ringing", "active"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (callError) return undefined;
  if (!row) return null;
  const { data: people, error: peopleError } = await supabase
    .from("chat_call_participants")
    .select("user_id, state, joined_at, left_at")
    .eq("call_id", row.id)
    .order("user_id");
  if (peopleError) return undefined;
  return {
    id: String(row.id),
    channelId: String(row.channel_id),
    kind: row.kind as ConnectCall["kind"],
    status: row.status as ConnectCall["status"],
    startedBy: String(row.started_by),
    startedAt: row.started_at ? String(row.started_at) : null,
    endedAt: row.ended_at ? String(row.ended_at) : null,
    createdAt: String(row.created_at),
    participants: (people ?? []).map((person) => ({
      userId: String(person.user_id),
      state: String(person.state),
      joinedAt: person.joined_at ? String(person.joined_at) : null,
      leftAt: person.left_at ? String(person.left_at) : null,
    })),
  };
}

export function useOngoingCall(userId: string, enabled = true) {
  const [call, setCall] = useState<ConnectCall | null>(null);
  const refreshRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!enabled) return;
    const supabase = createClient();
    let stopped = false;
    let running = false;
    let again = false;
    let ticks = 0;
    // A call left behind by this tab is held for a few minutes so the user can return.
    const holdUntil = Date.now() + 5 * 60_000;
    async function check() {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const saved = Date.now() < holdUntil ? rememberedCall(userId) : null;
        if (saved && ticks % 2 === 0) {
          await supabase.rpc("chat_call_heartbeat", { target: saved });
        }
        if (ticks % 6 === 0) await supabase.rpc("chat_close_stale_calls");
        ticks += 1;
        const next = await findOngoingCall(userId);
        if (stopped || next === undefined) return;
        if (saved && rememberedCall(userId) === saved) {
          if (next?.id === saved) rememberCall(userId, saved);
          else forgetCall(userId);
        }
        setCall((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      } catch {
        // The next check retries.
      } finally {
        running = false;
        if (again && !stopped) {
          again = false;
          void check();
        }
      }
    }
    refreshRef.current = () => void check();
    void check();
    const timer = window.setInterval(() => void check(), 5000);
    const wake = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    const channel = supabase
      .channel(liveTopic(`gg-ongoing-${userId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_call_participants", filter: `user_id=eq.${userId}` }, () => void check())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_calls" }, () => void check())
      .subscribe();
    return () => {
      stopped = true;
      refreshRef.current = () => undefined;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      void supabase.removeChannel(channel);
      setCall(null);
    };
  }, [enabled, userId]);

  const refresh = useCallback(() => refreshRef.current(), []);
  const clear = useCallback(() => setCall(null), []);
  return { call: enabled ? call : null, refresh, clear };
}

/** The people on the other side of a live call. */
export function ongoingPeers(call: ConnectCall, userId: string) {
  const others = call.participants.filter((person) => person.userId !== userId);
  const joined = others.filter((person) => person.state === "joined");
  const shown = joined.length ? joined : others.filter((person) => person.state === "ringing");
  if (shown.length) return shown.map((person) => person.userId);
  return call.startedBy !== userId ? [call.startedBy] : others.map((person) => person.userId);
}
