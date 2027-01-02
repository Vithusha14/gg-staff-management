"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PhoneMissed } from "lucide-react";
import { BrandMark } from "@/components/brand/brand-logo";
import { handOffCall } from "@/lib/connect/call-handoff";
import { IncomingCallCard } from "@/components/connect/incoming-call-card";
import { createClient } from "@/lib/supabase/client";
import { connectNames, parseBootstrap, TEAM_FALLBACK_NAME } from "@/lib/connect/types";
import { forgetCall, rememberCall } from "@/lib/connect/call-session";
import { ongoingPeers, useOngoingCall } from "@/lib/connect/ongoing-call";
import { dismissIncomingCall, useIncomingCall } from "@/lib/connect/incoming-calls";
import {
  armCallAlerts,
  armCallSound,
  playMissedTone,
  stopRingtone,
  useCallSound,
  useIncomingCallSignal,
  type OpenConnect,
} from "@/lib/connect/ringtone";
import { syncCallAlerts, useCallPushRegistration } from "@/lib/connect/push-client";

export function ConnectCallAlert({ userId, isStudent = false }: { userId: string; isStudent?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const onConnect = pathname.startsWith("/workspace/team-chat");
  const fallback = isStudent ? TEAM_FALLBACK_NAME : "Someone";
  const [names, setNames] = useState<Record<string, string>>({});
  const namesRef = useRef<Record<string, string>>({});
  const [missed, setMissed] = useState<{ id: string; from: string; kind: string } | null>(null);
  const soundOn = useCallSound();
  const { call: incoming } = useIncomingCall(userId, !onConnect, {
    onMissed: (call) => setMissed({ id: call.id, from: namesRef.current[call.startedBy] ?? fallback, kind: call.kind }),
  });
  const [accepting, setAccepting] = useState<string | null>(null);
  const [nameWait, setNameWait] = useState<string | null>(null);
  const waiting = incoming && incoming.id !== accepting ? incoming : null;
  const caller = waiting ? names[waiting.startedBy] ?? fallback : "";
  const callerKnown = Boolean(waiting && (names[waiting.startedBy] || nameWait === waiting.id));
  useIncomingCallSignal(waiting, caller, callerKnown);

  const waitingId = waiting?.id ?? null;
  useEffect(() => {
    if (!waitingId) return;
    router.prefetch("/workspace/team-chat");
    const timer = window.setTimeout(() => setNameWait(waitingId), 1500);
    return () => window.clearTimeout(timer);
  }, [waitingId, router]);

  useEffect(() => (onConnect ? undefined : armCallAlerts()), [onConnect]);

  useCallPushRegistration(userId);

  useEffect(() => {
    armCallSound();
    const open = (event: Event) => {
      const { channelId, answer } = (event as CustomEvent<OpenConnect | undefined>).detail ?? {};
      if (window.location.pathname.startsWith("/workspace/team-chat")) {
        window.dispatchEvent(new CustomEvent<OpenConnect>("gg-connect-alert", { detail: { channelId, answer } }));
        return;
      }
      const query = new URLSearchParams();
      if (channelId) query.set("channel", channelId);
      if (answer) query.set("answer", answer);
      const search = query.toString();
      router.push(`/workspace/team-chat${search ? `?${search}` : ""}`);
    };
    window.addEventListener("gg-connect-open", open);
    return () => window.removeEventListener("gg-connect-open", open);
  }, [router]);

  const callerId = incoming?.startedBy ?? null;
  const channelId = incoming?.channelId ?? null;
  useEffect(() => {
    if (!callerId || !channelId || namesRef.current[callerId]) return;
    const supabase = createClient();
    let cancelled = false;
    const remember = (found: Record<string, string>) => {
      if (cancelled) return;
      namesRef.current = { ...namesRef.current, ...found };
      setNames(namesRef.current);
    };
    void supabase
      .from("notifications")
      .select("title")
      .eq("user_id", userId)
      .eq("created_by", callerId)
      .eq("notification_type", `gg_connect_call:${channelId}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        const match = /^(.*) (?:is calling · (?:audio|video)|invited you to a meeting)$/.exec(String(data?.title ?? ""));
        if (match && !namesRef.current[callerId]) remember({ [callerId]: match[1] });
      });
    void supabase.rpc("chat_bootstrap").then(({ data }) => {
      if (data) remember(connectNames(parseBootstrap(data)));
    });
    return () => {
      cancelled = true;
    };
  }, [callerId, channelId, userId]);

  useEffect(() => {
    if (!missed || !soundOn || onConnect) return;
    playMissedTone();
  }, [missed, onConnect, soundOn]);

  const { call: ongoing, refresh: refreshOngoing, clear: clearOngoing } = useOngoingCall(userId, !onConnect);
  const ongoingId = ongoing?.id ?? null;
  useEffect(() => {
    if (!ongoingId) return;
    let cancelled = false;
    void createClient().rpc("chat_bootstrap").then(({ data }) => {
      if (cancelled || !data) return;
      namesRef.current = { ...namesRef.current, ...connectNames(parseBootstrap(data)) };
      setNames(namesRef.current);
    });
    return () => {
      cancelled = true;
    };
  }, [ongoingId]);

  if (onConnect) return null;

  const ongoingWith = ongoing ? ongoingPeers(ongoing, userId).map((id) => names[id] ?? fallback).join(", ") : "";

  return (
    <>
      {ongoing ? (
        <section aria-label="Call in progress" className="fixed bottom-4 left-1/2 z-[60] flex w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--text-primary)] shadow-xl">
          <span className="relative shrink-0">
            <BrandMark className="size-10 overflow-hidden rounded-full" />
            <span className="absolute bottom-0 right-0 size-3 animate-pulse rounded-full border-2 border-[var(--bg-card)] bg-emerald-400" />
          </span>
          <div className="min-w-[8rem] flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-300">
              {ongoing.status === "ringing" ? "Calling" : `${ongoing.kind === "video" ? "Video" : ongoing.kind === "meeting" ? "Meeting" : "Audio"} call in progress`}
            </p>
            <p className="truncate font-semibold">{ongoingWith || fallback}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => {
              rememberCall(userId, ongoing.id);
              router.push(`/workspace/team-chat?channel=${ongoing.channelId}`);
            }}>Return to call</button>
            <button type="button" className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => {
              forgetCall(userId);
              void createClient().rpc("chat_end_call", { target: ongoing.id, everyone: false }).then(({ error }) => {
                if (error) refreshOngoing();
                else {
                  clearOngoing();
                  syncCallAlerts(ongoing.id);
                }
              });
            }}>{ongoing.kind === "meeting" ? "Leave" : "End"}</button>
          </div>
        </section>
      ) : null}
      {waiting ? (
        <IncomingCallCard
          name={caller}
          kind={waiting.kind}
          soundOn={soundOn}
          createdAt={waiting.createdAt}
          when={new Date(waiting.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
          acceptLabel="Accept"
          onDecline={() => {
            stopRingtone();
            dismissIncomingCall(waiting.id);
            const supabase = createClient();
            void supabase.rpc("chat_respond_call", { target: waiting.id, accept: false }).then(() => undefined);
          }}
          onAccept={() => {
            stopRingtone();
            if (!ongoing) {
              handOffCall(userId, waiting);
              setAccepting(waiting.id);
            }
            router.push(`/workspace/team-chat?channel=${waiting.channelId}`);
          }}
        />
      ) : null}
      {accepting && incoming?.id === accepting ? (
        <p role="status" className="fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] shadow-xl">
          Connecting your call...
        </p>
      ) : null}
      {missed ? (
        <div role="status" className="fixed bottom-4 right-4 z-[60] w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-[var(--text-primary)] shadow-xl">
          <div className="flex items-start gap-3">
            <span className="relative shrink-0">
              <BrandMark className="size-11 overflow-hidden rounded-full" />
              <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-[var(--bg-card)] bg-rose-600 text-white">
                <PhoneMissed className="size-2.5" aria-hidden />
              </span>
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-300">Missed {missed.kind === "video" ? "video call" : missed.kind === "meeting" ? "meeting" : "audio call"}</p>
              <p className="truncate text-sm font-bold">{missed.from}</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{soundOn ? "This call was not answered." : "Turn call sound on in GG Connect to hear the next one."}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => { setMissed(null); router.push("/workspace/team-chat"); }}>Open GG Connect</button>
            <button type="button" className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold" onClick={() => setMissed(null)}>Dismiss</button>
          </div>
        </div>
      ) : null}
    </>
  );
}
