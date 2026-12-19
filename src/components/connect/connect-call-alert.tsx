"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { IncomingCallCard } from "@/components/connect/incoming-call-card";
import { createClient } from "@/lib/supabase/client";
import { parseBootstrap, type ConnectCall } from "@/lib/connect/types";
import {
  armCallSound,
  playMissedTone,
  requestCallAlerts,
  showIncomingNotification,
  startRingtone,
  stopRingtone,
  useCallSound,
} from "@/lib/connect/ringtone";

export function ConnectCallAlert({ userId }: { userId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const onConnect = pathname.startsWith("/workspace/team-chat");
  const [incoming, setIncoming] = useState<ConnectCall | null>(null);
  const [caller, setCaller] = useState("Someone");
  const [missed, setMissed] = useState<{ id: string; from: string; kind: string } | null>(null);
  const soundOn = useCallSound();

  useEffect(() => {
    armCallSound();
    const open = () => {
      if (!window.location.pathname.startsWith("/workspace/team-chat")) router.push("/workspace/team-chat");
    };
    window.addEventListener("gg-connect-open", open);
    return () => window.removeEventListener("gg-connect-open", open);
  }, [router]);

  useEffect(() => {
    if (onConnect) {
      stopRingtone();
      return;
    }
    const supabase = createClient();
    let cancelled = false;
    const dismissed = new Set<string>();

    async function show(call: ConnectCall) {
      if (cancelled || dismissed.has(call.id)) return;
      if (call.participants.some((person) => person.userId === userId && person.state !== "ringing")) return;
      if (call.status !== "ringing" && call.status !== "active") return;
      const { data } = await supabase.rpc("chat_bootstrap");
      const people = data ? parseBootstrap(data).people : [];
      if (cancelled || dismissed.has(call.id)) return;
      const name = people.find((person) => person.id === call.startedBy)?.name ?? "Someone";
      setCaller(name);
      setIncoming(call);
      showIncomingNotification(
        call.kind === "video" ? "Incoming video call" : call.kind === "meeting" ? "Incoming meeting" : "Incoming audio call",
        `${name} is calling you in GG Connect.`,
        call.id,
      );
    }

    void supabase
      .from("chat_call_participants")
      .select("call_id")
      .eq("user_id", userId)
      .eq("state", "ringing")
      .limit(1)
      .then(async ({ data }) => {
        const callId = data?.[0]?.call_id;
        if (!callId || cancelled) return;
        const loaded = await readCall(supabase, String(callId));
        if (loaded) await show(loaded);
      });

    const channel = supabase
      .channel(`gg-call-alert-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_call_participants", filter: `user_id=eq.${userId}` }, (payload) => {
        const row = payload.new as { call_id?: string; state?: string };
        if (!row.call_id) return;
        void readCall(supabase, row.call_id).then(async (call) => {
          if (!call || cancelled) return;
          if (row.state === "ringing") await show(call);
          if (row.state === "missed") {
            dismissed.add(call.id);
            setIncoming((current) => (current?.id === call.id ? null : current));
            const { data } = await supabase.rpc("chat_bootstrap");
            const people = data ? parseBootstrap(data).people : [];
            const from = people.find((person) => person.id === call.startedBy)?.name ?? "Someone";
            setMissed({ id: call.id, from, kind: call.kind });
          }
          if (row.state === "declined" || call.status === "ended" || call.status === "declined") {
            dismissed.add(call.id);
            setIncoming((current) => (current?.id === call.id ? null : current));
          }
        });
      })
      .subscribe();

    return () => {
      cancelled = true;
      stopRingtone();
      void supabase.removeChannel(channel);
    };
  }, [onConnect, userId]);

  useEffect(() => {
    if (onConnect || !incoming || !soundOn) {
      stopRingtone();
      return;
    }
    startRingtone();
    return () => stopRingtone();
  }, [incoming, onConnect, soundOn]);

  useEffect(() => {
    if (!missed || !soundOn || onConnect) return;
    playMissedTone();
  }, [missed, onConnect, soundOn]);

  if (onConnect) return null;

  return (
    <>
      {incoming ? (
        <IncomingCallCard
          name={caller}
          kind={incoming.kind}
          soundOn={soundOn}
          when={new Date(incoming.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
          acceptLabel="Open to answer"
          onDecline={() => {
            const supabase = createClient();
            void supabase.rpc("chat_respond_call", { target: incoming.id, accept: false });
            setIncoming(null);
            stopRingtone();
          }}
          onAccept={() => {
            requestCallAlerts();
            stopRingtone();
            router.push("/workspace/team-chat");
          }}
        />
      ) : null}
      {missed ? (
        <div className="fixed bottom-4 right-4 z-[60] w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-[var(--text-primary)] shadow-xl">
          <p className="text-sm font-semibold">Missed {missed.kind === "video" ? "video" : missed.kind === "meeting" ? "meeting" : "audio"} call</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{missed.from} called you. {soundOn ? "A short missed-call sound played." : "Turn call sound on in GG Connect to hear the next one."}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white" onClick={() => { setMissed(null); router.push("/workspace/team-chat"); }}>Open GG Connect</button>
            <button type="button" className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold" onClick={() => setMissed(null)}>Dismiss</button>
          </div>
        </div>
      ) : null}
    </>
  );
}

async function readCall(supabase: ReturnType<typeof createClient>, callId: string): Promise<ConnectCall | null> {
  const { data } = await supabase
    .from("chat_calls")
    .select("id, channel_id, kind, status, started_by, started_at, ended_at, created_at")
    .eq("id", callId)
    .maybeSingle();
  if (!data) return null;
  const { data: participants } = await supabase.from("chat_call_participants").select("user_id, state").eq("call_id", callId);
  return {
    id: String(data.id),
    channelId: String(data.channel_id),
    kind: data.kind as ConnectCall["kind"],
    status: data.status as ConnectCall["status"],
    startedBy: String(data.started_by),
    startedAt: data.started_at ? String(data.started_at) : null,
    endedAt: data.ended_at ? String(data.ended_at) : null,
    createdAt: String(data.created_at),
    participants: (participants ?? []).map((person) => ({ userId: String(person.user_id), state: String(person.state) })),
  };
}
