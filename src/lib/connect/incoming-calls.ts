"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ConnectCall } from "@/lib/connect/types";
import { RING_TIMEOUT_MS } from "@/lib/connect/call-session";

type RingingCall = Pick<ConnectCall, "id" | "channelId" | "startedBy" | "kind" | "createdAt">;

const dismissed = new Set<string>();
const listeners = new Set<() => void>();
let bus: BroadcastChannel | null = null;

function notify() {
  listeners.forEach((listener) => listener());
}

function channelBus() {
  if (bus || typeof BroadcastChannel === "undefined") return bus;
  bus = new BroadcastChannel("gg-connect-calls");
  bus.onmessage = (event: MessageEvent<{ id?: string; dismissed?: boolean }>) => {
    const { id, dismissed: off } = event.data ?? {};
    if (!id) return;
    if (off) dismissed.add(id);
    else dismissed.delete(id);
    notify();
  };
  return bus;
}

/** Stop offering a call in every open tab, for example once the user has answered it. */
export function dismissIncomingCall(id: string) {
  dismissed.add(id);
  channelBus()?.postMessage({ id, dismissed: true });
  notify();
}

export function restoreIncomingCall(id: string) {
  dismissed.delete(id);
  channelBus()?.postMessage({ id, dismissed: false });
  notify();
}

export function liveTopic(name: string) {
  return `${name}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Watches for calls ringing for this user. Realtime gives the fast path and a
 * short poll covers missed events, so every role sees the same alert.
 */
export function useIncomingCall(
  userId: string,
  enabled = true,
  options: { initial?: RingingCall | null; onMissed?: (call: RingingCall) => void } = {},
) {
  const [found, setFound] = useState<RingingCall | null>(options.initial ?? null);
  const [owner, setOwner] = useState<string | null>(options.initial ? userId : null);
  const [, setVersion] = useState(0);
  const refreshRef = useRef<() => void>(() => undefined);
  const missedRef = useRef(options.onMissed);

  useEffect(() => {
    missedRef.current = options.onMissed;
  });

  useEffect(() => {
    channelBus();
    const listener = () => {
      setVersion((value) => value + 1);
      refreshRef.current();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const initialRef = useRef(options.initial ?? null);

  useEffect(() => {
    if (!enabled) return;
    const supabase = createClient();
    let stopped = false;
    let running = false;
    let again = false;
    let ringingSince: { id: string; at: number; checked: number } | null = null;
    let shown: RingingCall | null = initialRef.current;
    initialRef.current = null;
    let retry: number | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function settle(next: RingingCall | null) {
      const previous = shown;
      shown = next;
      if (previous?.id !== next?.id) window.dispatchEvent(new Event("gg-notifications-changed"));
      setOwner(userId);
      setFound((current) => (current?.id === next?.id ? current : next));
      if (!previous || previous.id === next?.id || dismissed.has(previous.id)) return;
      const { data } = await supabase
        .from("chat_call_participants")
        .select("state")
        .eq("call_id", previous.id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!stopped && data?.state === "missed") missedRef.current?.(previous);
    }

    async function check() {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const { data: rows, error } = await supabase
          .from("chat_call_participants")
          .select("call_id")
          .eq("user_id", userId)
          .eq("state", "ringing");
        if (stopped || error) return;
        const ids = (rows ?? []).map((row) => String(row.call_id)).filter((id) => !dismissed.has(id));
        if (!ids.length) {
          await settle(null);
          return;
        }
        const { data: call, error: callError } = await supabase
          .from("chat_calls")
          .select("id, channel_id, started_by, kind, created_at")
          .in("id", ids)
          .in("status", ["ringing", "active"])
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (stopped || callError) return;
        if (call) {
          const id = String(call.id);
          if (ringingSince?.id !== id) {
            const age = Date.now() - new Date(String(call.created_at)).getTime();
            ringingSince = { id, at: Date.now() - (age > 0 && age < RING_TIMEOUT_MS.meeting ? age : 0), checked: 0 };
          }
          const limit = RING_TIMEOUT_MS[call.kind === "meeting" ? "meeting" : "call"];
          if (Date.now() - ringingSince.at > limit && Date.now() - ringingSince.checked > 5000) {
            ringingSince.checked = Date.now();
            await supabase.rpc("chat_call_heartbeat", { target: id });
          }
        }
        await settle(call ? {
          id: String(call.id),
          channelId: String(call.channel_id),
          startedBy: String(call.started_by),
          kind: call.kind as ConnectCall["kind"],
          createdAt: String(call.created_at),
        } : null);
      } catch {
        // The next poll retries.
      } finally {
        running = false;
        if (again && !stopped) {
          again = false;
          void check();
        }
      }
    }

    function subscribe() {
      const next = supabase
        .channel(liveTopic(`gg-incoming-${userId}`))
        .on("postgres_changes", { event: "*", schema: "public", table: "chat_call_participants", filter: `user_id=eq.${userId}` }, () => void check())
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_calls" }, () => void check())
        .subscribe((status) => {
          if (stopped || channel !== next) return;
          if (status === "SUBSCRIBED") void check();
          if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") && retry === null) {
            retry = window.setTimeout(() => {
              retry = null;
              if (stopped) return;
              channel = null;
              void supabase.removeChannel(next);
              subscribe();
            }, 3000);
          }
        });
      channel = next;
    }

    refreshRef.current = () => void check();
    void check();
    subscribe();
    const timer = window.setInterval(() => void check(), 2000);
    const wake = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);

    return () => {
      stopped = true;
      setOwner(null);
      refreshRef.current = () => undefined;
      window.clearInterval(timer);
      if (retry !== null) window.clearTimeout(retry);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled, userId]);

  const refresh = useCallback(() => refreshRef.current(), []);
  const call = enabled && owner === userId && found && !dismissed.has(found.id) ? found : null;
  return { call, refresh };
}
