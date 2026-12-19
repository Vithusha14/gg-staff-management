"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Hash,
  Lock,
  Megaphone,
  Phone,
  Pin,
  Plus,
  Search,
  Send,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { CallEventCard, CallHistory, CallLogLine } from "@/components/connect/call-history";
import { CallRoom } from "@/components/connect/call-room";
import { IncomingCallCard } from "@/components/connect/incoming-call-card";
import { getPositionLabel } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/client";
import {
  parseBootstrap,
  parseDetail,
  parseMessages,
  type ConnectBootstrap,
  type ConnectCall,
  type ConnectChannel,
  type ConnectDetail,
  type ConnectMessage,
  type ConnectPerson,
} from "@/lib/connect/types";
import {
  armCallSound,
  playMissedTone,
  previewCallSound,
  requestCallAlerts,
  setCallSoundEnabled,
  showIncomingNotification,
  startRingtone,
  stopRingtone,
  useCallSound,
} from "@/lib/connect/ringtone";

const EMOJIS = ["👍", "✅", "❤️", "🎉", "👀", "😄"];
const ONLINE_MS = 35000;

type LiveCall = {
  id: string;
  kind: "audio" | "video" | "meeting";
  channelId: string;
  startedBy: string;
  startedAt: string | null;
  placeCall: boolean;
  openedAt: string;
  participants: { userId: string; state: string }[];
};

export function GgConnect({
  me,
  isAdmin,
  setupNeeded,
  loadError,
  initial,
}: {
  me: { id: string; name: string; role: string };
  isAdmin: boolean;
  setupNeeded: boolean;
  loadError: string | null;
  initial: ConnectBootstrap | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [boot, setBoot] = useState<ConnectBootstrap | null>(initial);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConnectMessage[]>([]);
  const [detail, setDetail] = useState<ConnectDetail>({ members: [], pins: [] });
  const [pane, setPane] = useState<"list" | "thread" | "info">("list");
  const [section, setSection] = useState<"chat" | "calls" | "teams">("chat");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(loadError);
  const [notice, setNotice] = useState<string | null>(null);
  const [typing, setTyping] = useState<string[]>([]);
  const [livePresence, setLivePresence] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"channel" | "dm" | "group" | "meeting" | "team" | null>(null);
  const [live, setLive] = useState<LiveCall | null>(null);
  const [incoming, setIncoming] = useState<ConnectCall | null>(() => ringingFor(initial?.calls, me.id));
  const [missed, setMissed] = useState<{ id: string; from: string; kind: ConnectCall["kind"] } | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [callScope, setCallScope] = useState<"pending" | "yours" | "everyone" | "missing">("pending");
  const callSound = useCallSound();
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [searchHits, setSearchHits] = useState<{ id: string; channelId: string; body: string; senderId: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<number | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const namesRef = useRef<Record<string, string>>({});
  const dismissedCalls = useRef(new Set<string>());
  const playedMissed = useRef<string | null>(null);
  const notifiedCall = useRef<string | null>(null);

  const people = useMemo(() => boot?.people ?? [], [boot]);
  const names = useMemo(() => Object.fromEntries(people.map((person) => [person.id, person.name])), [people]);
  const presence = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of boot?.presence ?? []) map[row.userId] = row.lastSeenAt;
    return { ...map, ...livePresence };
  }, [boot, livePresence]);
  const selectedId = chosenId ?? boot?.channels.find((channel) => channel.slug === "general")?.id ?? boot?.channels[0]?.id ?? null;

  async function refresh() {
    const { data, error: rpcError } = await supabase.rpc("chat_bootstrap");
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const next = parseBootstrap(data);
    const history = await supabase.rpc("chat_call_history");
    if (!history.error && history.data && typeof history.data === "object") {
      const payload = history.data as { calls?: unknown; everyone?: boolean };
      next.calls = parseBootstrap({ calls: payload.calls }).calls;
      setCallScope(payload.everyone ? "everyone" : "yours");
    }
    setBoot(next);
  }

  async function openChannel(channelId: string, mobile = true) {
    setChosenId(channelId);
    setSection("chat");
    if (mobile) setPane("thread");
    setReplyTo(null);
    setEditing(null);
    const [messageRes, detailRes] = await Promise.all([
      supabase.rpc("chat_messages", { target: channelId, before: null }),
      supabase.rpc("chat_channel_detail", { target: channelId }),
      supabase.rpc("chat_mark_read", { target: channelId }),
    ]);
    if (messageRes.error) setError(messageRes.error.message);
    else setMessages(parseMessages(messageRes.data));
    if (!detailRes.error) setDetail(parseDetail(detailRes.data));
    setBoot((current) =>
      current
        ? { ...current, channels: current.channels.map((channel) => (channel.id === channelId ? { ...channel, unread: 0 } : channel)) }
        : current,
    );
  }

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || setupNeeded) return;
    let cancelled = false;
    void Promise.all([
      supabase.rpc("chat_messages", { target: selectedId, before: null }),
      supabase.rpc("chat_channel_detail", { target: selectedId }),
      supabase.rpc("chat_mark_read", { target: selectedId }),
    ]).then(([messageRes, detailRes]) => {
      if (cancelled) return;
      if (messageRes.error) setError(messageRes.error.message);
      else setMessages(parseMessages(messageRes.data));
      if (!detailRes.error) setDetail(parseDetail(detailRes.data));
    });
    return () => {
      cancelled = true;
    };
  }, [selectedId, setupNeeded, supabase]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    namesRef.current = names;
  }, [names]);

  useEffect(() => {
    armCallSound();
  }, []);

  useEffect(() => {
    if (setupNeeded) return;
    let cancelled = false;
    void supabase.rpc("chat_call_history").then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data || typeof data !== "object") {
        const message = error?.message ?? "";
        if (/chat_call_history|schema cache|PGRST202|42883/i.test(message)) setCallScope("missing");
        return;
      }
      const payload = data as { calls?: unknown; everyone?: boolean };
      const calls = parseBootstrap({ calls: payload.calls }).calls;
      setCallScope(payload.everyone ? "everyone" : "yours");
      setBoot((current) => (current ? { ...current, calls } : current));
    });
    return () => {
      cancelled = true;
    };
  }, [setupNeeded, supabase, historyTick]);

  useEffect(() => {
    if (!incoming || live || !callSound) {
      stopRingtone();
      return;
    }
    startRingtone();
    return () => stopRingtone();
  }, [incoming, live, callSound]);

  useEffect(() => {
    if (!incoming || live || notifiedCall.current === incoming.id) return;
    const from = names[incoming.startedBy];
    if (!from) return;
    notifiedCall.current = incoming.id;
    const label = incoming.kind === "video" ? "Incoming video call" : incoming.kind === "meeting" ? "Incoming meeting" : "Incoming audio call";
    showIncomingNotification(label, `${from} is calling you in GG Connect.`, incoming.id);
  }, [incoming, live, names]);

  useEffect(() => {
    if (!missed || !callSound || playedMissed.current === missed.id) return;
    playedMissed.current = missed.id;
    playMissedTone();
  }, [missed, callSound]);

  useEffect(() => {
    if (setupNeeded) return;
    let cancelled = false;
    void supabase
      .from("chat_call_participants")
      .select("call_id")
      .eq("user_id", me.id)
      .eq("state", "ringing")
      .limit(1)
      .then(async ({ data: rows }) => {
        const callId = rows?.[0]?.call_id;
        if (!callId || cancelled || dismissedCalls.current.has(String(callId))) return;
        const { data } = await supabase.from("chat_calls").select("id, channel_id, kind, status, started_by, started_at, ended_at, created_at").eq("id", callId).maybeSingle();
        if (!data || cancelled) return;
        const { data: participants } = await supabase.from("chat_call_participants").select("user_id, state").eq("call_id", callId);
        const call = toCall(data, participants ?? []);
        if (call.status !== "ringing" && call.status !== "active") return;
        if (cancelled || dismissedCalls.current.has(call.id)) return;
        setIncoming((current) => current ?? call);
      });
    const beat = () => {
      void supabase.from("chat_presence").upsert({ user_id: me.id, last_seen_at: new Date().toISOString() });
    };
    beat();
    const timer = window.setInterval(beat, 20000);
    const channel = supabase
      .channel(`gg-connect-${me.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, () => {
        const current = selectedIdRef.current;
        if (current) void supabase.rpc("chat_messages", { target: current, before: null }).then(({ data }) => {
          if (data) setMessages(parseMessages(data));
        });
        void refresh();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_presence" }, (payload) => {
        const row = payload.new as { user_id?: string; last_seen_at?: string };
        if (row.user_id && row.last_seen_at) {
          setLivePresence((current) => ({ ...current, [row.user_id as string]: row.last_seen_at as string }));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_call_participants", filter: `user_id=eq.${me.id}` }, (payload) => {
        const row = payload.new as { call_id?: string; state?: string };
        if (!row.call_id) return;
        void supabase.from("chat_calls").select("id, channel_id, kind, status, started_by, started_at, ended_at, created_at").eq("id", row.call_id).maybeSingle().then(async ({ data }) => {
          if (!data) return;
          const { data: participants } = await supabase.from("chat_call_participants").select("user_id, state, joined_at, left_at").eq("call_id", row.call_id);
          const call = toCall(data, participants ?? []);
          if (row.state === "ringing" && (call.status === "ringing" || call.status === "active") && !dismissedCalls.current.has(call.id)) setIncoming(call);
          if (row.state === "missed") {
            setMissed({ id: call.id, from: namesRef.current[call.startedBy] ?? "Someone", kind: call.kind });
          }
          if (row.state === "declined" || call.status === "ended" || call.status === "missed" || call.status === "declined") {
            setIncoming((current) => (current?.id === call.id ? null : current));
            setHistoryTick((current) => current + 1);
          }
          setLive((current) => (current && current.id === call.id ? { ...current, startedAt: call.startedAt, participants: call.participants, kind: call.kind } : current));
        });
      })
      .subscribe();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
    // The subscription follows the signed-in user for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, setupNeeded]);

  useEffect(() => {
    if (!live?.id || setupNeeded) return;
    const callId = live.id;
    let cancelled = false;
    async function pull() {
      const { data } = await supabase.from("chat_calls").select("id, channel_id, kind, status, started_by, started_at, ended_at, created_at").eq("id", callId).maybeSingle();
      if (!data || cancelled) return;
      const { data: participants } = await supabase.from("chat_call_participants").select("user_id, state, joined_at, left_at").eq("call_id", callId);
      if (cancelled) return;
      const call = toCall(data, participants ?? []);
      if (call.status === "ended" || call.status === "missed" || call.status === "declined") {
        setStream((current) => {
          current?.getTracks().forEach((track) => track.stop());
          return null;
        });
        setLive(null);
        setHistoryTick((current) => current + 1);
        return;
      }
      setLive((current) => (current && current.id === callId ? { ...current, startedAt: call.startedAt, participants: call.participants, kind: call.kind } : current));
    }
    void pull();
    const timer = window.setInterval(() => void pull(), 1500);
    const channel = supabase
      .channel(`gg-live-call-${callId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_call_participants", filter: `call_id=eq.${callId}` }, () => void pull())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_calls", filter: `id=eq.${callId}` }, () => void pull())
      .subscribe();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [live?.id, setupNeeded, supabase]);

  useEffect(() => {
    if (!selectedId || setupNeeded) return;
    const channel = supabase
      .channel(`gg-typing-${selectedId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_typing", filter: `channel_id=eq.${selectedId}` }, () => {
        void supabase.from("chat_typing").select("user_id, updated_at").eq("channel_id", selectedId).then(({ data }) => {
          const fresh = (data ?? [])
            .filter((row) => row.user_id !== me.id && Date.now() - new Date(String(row.updated_at)).getTime() < 4000)
            .map((row) => names[String(row.user_id)] ?? "Someone");
          setTyping(fresh);
        });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [selectedId, setupNeeded, supabase, me.id, names]);

  const channels = boot?.channels ?? [];
  const selected = channels.find((channel) => channel.id === selectedId) ?? null;
  const filtered = channels.filter((channel) => {
    const title = channelTitle(channel, names).toLowerCase();
    return title.includes(query.trim().toLowerCase());
  });
  const channelList = filtered.filter((channel) => channel.kind === "channel");
  const directList = filtered.filter((channel) => channel.kind === "dm");
  const groupList = filtered.filter((channel) => channel.kind === "group");

  async function send(text: string) {
    if (!selected) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("chat_send_message", {
      target: selected.id,
      content: text,
      reply: replyTo,
      attachment: null,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setDraft("");
    setReplyTo(null);
    await openChannel(selected.id, false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    await send(text);
  }

  function onType(value: string) {
    setDraft(value);
    if (!selected) return;
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      void supabase.from("chat_typing").upsert({ channel_id: selected.id, user_id: me.id, updated_at: new Date().toISOString() });
    }, 400);
  }

  async function attach(file: File) {
    if (!selected) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Files must be 10 MB or smaller.");
      return;
    }
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const path = `${selected.id}/${me.id}/${crypto.randomUUID()}-${safe}`;
    setBusy(true);
    const uploaded = await supabase.storage.from("gg-connect-files").upload(path, file, { contentType: file.type, upsert: false });
    if (uploaded.error) {
      setBusy(false);
      setError(uploaded.error.message);
      return;
    }
    const { error: rpcError } = await supabase.rpc("chat_send_message", {
      target: selected.id,
      content: file.name,
      reply: null,
      attachment: { path, name: file.name, mime: file.type, size: file.size },
    });
    setBusy(false);
    if (rpcError) setError(rpcError.message);
    else await openChannel(selected.id, false);
  }

  async function react(messageId: string, emoji: string) {
    const mine = messages.find((message) => message.id === messageId)?.reactions.some((reaction) => reaction.userId === me.id && reaction.emoji === emoji);
    const result = mine
      ? await supabase.from("chat_message_reactions").delete().eq("message_id", messageId).eq("user_id", me.id).eq("emoji", emoji)
      : await supabase.from("chat_message_reactions").insert({ message_id: messageId, user_id: me.id, emoji });
    if (result.error) setError(result.error.message);
    else if (selected) await openChannel(selected.id, false);
  }

  async function saveEdit(messageId: string, content: string) {
    const { error: rpcError } = await supabase.rpc("chat_edit_message", { message: messageId, content });
    if (rpcError) setError(rpcError.message);
    setEditing(null);
    if (selected) await openChannel(selected.id, false);
  }

  async function removeMessage(messageId: string) {
    const { error: rpcError } = await supabase.rpc("chat_delete_message", { message: messageId });
    if (rpcError) setError(rpcError.message);
    else if (selected) await openChannel(selected.id, false);
  }

  function stopStream() {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
  }

  async function startCall(kind: "audio" | "video" | "meeting", channel: ConnectChannel, invitees: string[]) {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support calls.");
      return;
    }
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia(callMedia(kind === "video"));
    } catch (cause) {
      setError(mediaError(cause, kind === "video" ? "video" : "audio"));
      return;
    }
    if (media.getAudioTracks().length === 0) {
      media.getTracks().forEach((track) => track.stop());
      setError("The microphone did not start, so the other person would not hear you. Allow the microphone and try again.");
      return;
    }
    media.getAudioTracks().forEach((track) => {
      track.enabled = true;
    });
    const { data, error: rpcError } = await supabase.rpc("chat_start_call", { target: channel.id, call_kind: kind, invitees });
    if (rpcError || !data) {
      media.getTracks().forEach((track) => track.stop());
      setError(rpcError?.message ?? "The call could not be started.");
      return;
    }
    setStream(media);
    dismissedCalls.current.add(String(data));
    setIncoming(null);
    setLive({
      id: String(data),
      kind,
      channelId: channel.id,
      startedBy: me.id,
      startedAt: null,
      placeCall: true,
      openedAt: new Date().toISOString(),
      participants: [{ userId: me.id, state: "joined" }, ...invitees.map((userId) => ({ userId, state: "ringing" }))],
    });
  }

  async function acceptCall() {
    if (!incoming) return;
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia(callMedia(incoming.kind === "video"));
    } catch (cause) {
      setError(mediaError(cause, incoming.kind === "video" ? "video" : "audio"));
      return;
    }
    if (media.getAudioTracks().length === 0) {
      media.getTracks().forEach((track) => track.stop());
      setError("The microphone did not start, so the other person would not hear you. Allow the microphone and accept again.");
      return;
    }
    media.getAudioTracks().forEach((track) => {
      track.enabled = true;
    });
    const { error: rpcError } = await supabase.rpc("chat_respond_call", { target: incoming.id, accept: true });
    if (rpcError) {
      media.getTracks().forEach((track) => track.stop());
      setError(rpcError.message);
      return;
    }
    const { data: callRow } = await supabase.from("chat_calls").select("id, channel_id, kind, status, started_by, started_at, ended_at, created_at").eq("id", incoming.id).maybeSingle();
    const { data: joined } = await supabase.from("chat_call_participants").select("user_id, state, joined_at, left_at").eq("call_id", incoming.id);
    dismissedCalls.current.add(incoming.id);
    setStream(media);
    setLive({
      id: incoming.id,
      kind: incoming.kind,
      channelId: incoming.channelId,
      startedBy: incoming.startedBy,
      startedAt: callRow?.started_at ? String(callRow.started_at) : incoming.startedAt ?? new Date().toISOString(),
      placeCall: false,
      openedAt: incoming.createdAt,
      participants: joined
        ? joined.map((person) => ({ userId: String(person.user_id), state: String(person.state) }))
        : incoming.participants.map((person) => (person.userId === me.id ? { ...person, state: "joined" } : person)),
    });
    setIncoming(null);
  }

  async function declineCall() {
    if (!incoming) return;
    dismissedCalls.current.add(incoming.id);
    await supabase.rpc("chat_respond_call", { target: incoming.id, accept: false });
    setIncoming(null);
    stopRingtone();
  }

  function toggleCallSound() {
    const next = !callSound;
    setCallSoundEnabled(next);
    if (next) {
      requestCallAlerts();
      previewCallSound();
    } else stopRingtone();
  }

  async function finishCall(everyone: boolean) {
    if (!live) return;
    stopStream();
    await supabase.rpc("chat_end_call", { target: live.id, everyone });
    setLive(null);
    setHistoryTick((current) => current + 1);
    void refresh();
  }

  async function run(call: () => PromiseLike<{ error: { message: string } | null; data?: unknown }>, success: string) {
    setBusy(true);
    const result = await call();
    setBusy(false);
    if (result.error) setError(result.error.message);
    else {
      setNotice(success);
      setDialog(null);
      await refresh();
    }
    return result.data;
  }

  if (setupNeeded) {
    return (
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-6 text-[var(--text-primary)]">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">GG Connect</p>
        <h1 className="mt-1 text-2xl font-bold">Database setup is required</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
          Run <span className="font-semibold">supabase/migrations/20261218140000_gg_connect.sql</span> in the Supabase SQL editor, then refresh this page. No sample messages are included.
        </p>
      </section>
    );
  }

  const online = (userId: string) => {
    const seen = presence[userId];
    return Boolean(seen && now - new Date(seen).getTime() < ONLINE_MS);
  };
  const joinedPeers = (live?.participants ?? []).filter((person) => person.userId !== me.id && person.state === "joined").map((person) => person.userId);
  const threadItems = [
    ...messages.map((message) => ({ kind: "message" as const, at: message.createdAt, message, call: null as ConnectCall | null })),
    ...(boot?.calls ?? []).filter((call) => call.channelId === selectedId).map((call) => ({ kind: "call" as const, at: call.createdAt, message: null as ConnectMessage | null, call })),
  ].sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime());

  return (
    <div className="text-[var(--text-primary)]">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">Workspace</p>
          <h1 className="text-2xl font-bold">GG Connect</h1>
          <div className="mt-2 flex gap-1">
            {(["chat", "calls", "teams"] as const).map((item) => (
              <button key={item} type="button" onClick={() => { setSection(item); setPane("list"); }} className={`rounded-full px-3 py-1 text-xs font-semibold ${section === item ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"}`}>
                {item === "chat" ? "Chat" : item === "calls" ? "Calls" : "Teams"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={toggleCallSound} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold">
            {callSound ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
            {callSound ? "Call sound on" : "Call sound off"}
          </button>
        </div>
      </div>
      {error ? <Banner tone="bad" text={error} onClose={() => setError(null)} /> : null}
      {notice ? <Banner tone="ok" text={notice} onClose={() => setNotice(null)} /> : null}
      {missed && !live ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-400/40 dark:bg-amber-500/10 dark:text-amber-100">
          <p className="text-sm font-semibold">Missed {missed.kind === "video" ? "video" : missed.kind === "meeting" ? "meeting" : "audio"} call from {missed.from}. {callSound ? "A short sound played because call sound is on." : "Turn call sound on to hear the next missed call."}</p>
          <button type="button" onClick={() => setMissed(null)} className="rounded-full border border-current px-3 py-1.5 text-sm font-semibold">Dismiss</button>
        </div>
      ) : null}
      {incoming && !live ? (
        <IncomingCallCard
          name={names[incoming.startedBy] ?? "Someone"}
          kind={incoming.kind}
          soundOn={callSound}
          when={new Date(incoming.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
          acceptLabel="Accept"
          onAccept={() => void acceptCall()}
          onDecline={() => void declineCall()}
        />
      ) : null}

      {section === "calls" && !(live && stream) ? (
        <div className="h-[calc(100dvh-12rem)] min-h-[28rem] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <CallHistory
            calls={boot?.calls ?? []}
            meId={me.id}
            names={names}
            now={now}
            everyone={callScope === "everyone"}
            needsSql={isAdmin && callScope === "missing"}
            onOpen={(channelId) => { setSection("chat"); void openChannel(channelId); }}
            onCallBack={(call) => void callBack(call)}
          />
        </div>
      ) : null}

      <div className={`${section === "calls" && !(live && stream) ? "hidden" : "grid"} h-[calc(100dvh-8.5rem)] min-h-[36rem] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] md:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_18rem]`}>
        <aside className={`${pane === "list" ? "flex" : "hidden"} min-h-0 flex-col border-[var(--border)] md:flex md:border-r`}>
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-3">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[var(--accent)] text-xs font-bold text-white">GG</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">Global Guidance</p>
              <p className="text-[11px] text-[var(--text-muted)]">GG Connect</p>
            </div>
          </div>
          <div className="flex gap-1 px-3 pt-3">
            {(["chat", "calls", "teams"] as const).map((item) => (
              <button key={item} type="button" onClick={() => { setSection(item); setPane("list"); }} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${section === item ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"}`}>
                {item === "chat" ? "Chat" : item === "calls" ? "Calls" : "Teams"}
              </button>
            ))}
          </div>
          <label className="relative mx-3 mt-3 block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] py-1.5 pl-8 pr-2 text-sm outline-none" />
          </label>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2 py-3">
            {section === "chat" ? (
              <>
                <ChannelGroup title="Channels" action={isAdmin ? () => setDialog("channel") : undefined}>
                  {channelList.map((channel) => (
                    <ChannelButton key={channel.id} channel={channel} active={channel.id === selectedId} names={names} onClick={() => void openChannel(channel.id)} />
                  ))}
                </ChannelGroup>
                <ChannelGroup title="Direct messages" action={() => setDialog("dm")}>
                  {directList.map((channel) => (
                    <ChannelButton key={channel.id} channel={channel} active={channel.id === selectedId} names={names} online={channel.peerId ? online(channel.peerId) : false} onClick={() => void openChannel(channel.id)} />
                  ))}
                </ChannelGroup>
                <ChannelGroup title="Groups" action={() => setDialog("group")}>
                  {groupList.map((channel) => (
                    <ChannelButton key={channel.id} channel={channel} active={channel.id === selectedId} names={names} onClick={() => void openChannel(channel.id)} />
                  ))}
                </ChannelGroup>
              </>
            ) : null}
            {section === "calls" ? (
              <div className="space-y-2 px-1">
                <button type="button" onClick={() => setDialog("meeting")} className="w-full rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white">New meeting</button>
                <p className="px-1 text-[11px] leading-4 text-[var(--text-muted)]">Group meetings use a direct connection between up to 4 people. A media server is not configured for larger meetings.</p>
                {(boot?.calls ?? []).map((call) => (
                  <button key={call.id} type="button" className="block w-full text-left" onClick={() => void openChannel(call.channelId)}>
                    <CallLogLine call={call} meId={me.id} names={names} now={now} />
                  </button>
                ))}
                {(boot?.calls ?? []).length === 0 ? <p className="px-1 text-sm text-[var(--text-muted)]">No calls yet.</p> : null}
              </div>
            ) : null}
            {section === "teams" ? (
              <div className="space-y-2 px-1">
                {isAdmin ? (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setDialog("team")} className="rounded-lg bg-[var(--accent)] px-2 py-1 text-xs font-semibold text-white">New team</button>
                    <button type="button" onClick={() => void run(() => supabase.rpc("chat_create_suggested_teams"), "Suggested teams are ready. Add people from their real departments.")} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold">Add suggested</button>
                  </div>
                ) : null}
                {(boot?.teams ?? []).map((team) => (
                  <article key={team.id} className="rounded-xl border border-[var(--border)] p-3">
                    <p className="text-sm font-semibold">{team.name}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{team.members.length} people{team.departmentLabel ? ` · ${team.departmentLabel}` : ""}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {team.channelId ? <button type="button" className="text-xs font-semibold text-[var(--accent)]" onClick={() => void openChannel(team.channelId!)}>Open channel</button> : null}
                      {isAdmin && !team.channelId ? <button type="button" className="text-xs font-semibold text-[var(--accent)]" onClick={() => void run(async () => { const result = await supabase.rpc("chat_team_channel", { target: team.id }); if (!result.error && result.data) await openChannel(String(result.data), false); return result; }, "Team channel created.")}>Create channel</button> : null}
                      {isAdmin ? <button type="button" className="text-xs font-semibold text-[var(--accent)]" onClick={() => void run(() => supabase.rpc("chat_add_team_department", { target: team.id }), "Matching employees were added.")}>Add department</button> : null}
                    </div>
                  </article>
                ))}
                {(boot?.teams ?? []).length === 0 ? <p className="text-sm text-[var(--text-muted)]">No teams yet.</p> : null}
              </div>
            ) : null}
          </div>
          {isAdmin ? (
            <div className="border-t border-[var(--border)] p-3">
              <button type="button" onClick={() => void run(() => supabase.rpc("chat_sync_defaults"), "Default channel access now matches departments and positions.")} className="w-full rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs font-semibold">
                Update default channel access
              </button>
            </div>
          ) : null}
        </aside>

        <main className={`${pane === "thread" || section === "calls" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col md:flex`}>
          {live && stream ? (
            <CallRoom
              callId={live.id}
              kind={live.kind}
              me={me.id}
              placeCall={live.placeCall}
              peerIds={joinedPeers}
              party={(live.participants ?? []).filter((person) => person.userId !== me.id)}
              names={names}
              localStream={stream}
              outgoing={live.placeCall}
              openedAt={live.openedAt}
              startedAt={live.startedAt}
              onLeave={() => void finishCall(false)}
              onEndForEveryone={live.kind === "meeting" && live.startedBy === me.id ? () => void finishCall(true) : null}
            />
          ) : selected ? (
            <>
              <header className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-3">
                <button type="button" className="text-xs font-semibold text-[var(--accent)] md:hidden" onClick={() => setPane("list")}>Back</button>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-bold">{channelTitle(selected, names)}</h2>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">{selected.description || (typing.length ? `${typing.join(", ")} typing…` : `${detail.members.length || "—"} members`)}</p>
                </div>
                {selected.kind === "dm" && selected.peerId ? (
                  <>
                    <IconButton label="Audio call" onClick={() => void startCall("audio", selected, [selected.peerId!])}><Phone className="size-4" /></IconButton>
                    <IconButton label="Video call" onClick={() => void startCall("video", selected, [selected.peerId!])}><Video className="size-4" /></IconButton>
                  </>
                ) : null}
                {selected.kind === "group" ? (
                  <IconButton label="Start meeting" onClick={() => void startMeeting(selected)}><Video className="size-4" /></IconButton>
                ) : null}
                <IconButton label="Details" onClick={() => setPane("info")}><Users className="size-4" /></IconButton>
              </header>
              <MessageSearch supabase={supabase} onPick={(channelId) => void openChannel(channelId)} hits={searchHits} setHits={setSearchHits} />
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
                <button type="button" className="text-xs font-semibold text-[var(--accent)]" onClick={() => void loadEarlier(selected.id)}>Load earlier</button>
                {threadItems.length === 0 ? <p className="py-8 text-center text-sm text-[var(--text-muted)]">No messages yet. Say hello when you are ready.</p> : null}
                {threadItems.map((item) => {
                  if (item.kind === "call" && item.call) {
                    return <CallEventCard key={item.call.id} call={item.call} meId={me.id} names={names} now={now} onCallBack={(call) => void callBack(call)} />;
                  }
                  const message = item.message;
                  if (!message) return null;
                  return (
                  <article key={message.id} className="group rounded-xl px-2 py-1.5 hover:bg-[var(--bg-elevated)]">
                    <div className="flex items-baseline gap-2">
                      <p className="text-sm font-semibold">{names[message.senderId] ?? "Employee"}</p>
                      <time className="text-[11px] text-[var(--text-muted)]" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString()}</time>
                      {message.editedAt && !message.deletedAt ? <span className="text-[11px] text-[var(--text-muted)]">edited</span> : null}
                    </div>
                    {message.replyTo ? <p className="mt-1 text-[11px] text-[var(--text-muted)]">Reply to an earlier message</p> : null}
                    {editing === message.id ? (
                      <EditBox initial={message.body} onCancel={() => setEditing(null)} onSave={(value) => void saveEdit(message.id, value)} />
                    ) : (
                      <p className="whitespace-pre-wrap text-sm leading-6">{message.deletedAt ? "This message was removed." : message.body}</p>
                    )}
                    {message.attachments.map((file) => (
                      <button key={file.id} type="button" className="mt-1 block text-sm font-semibold text-[var(--accent)]" onClick={() => void openFile(supabase, file.path)}>{file.name}</button>
                    ))}
                    {message.reactions.length > 0 ? (
                      <p className="mt-1 text-xs">{countReactions(message).map((item) => `${item.emoji} ${item.count}`).join("  ")}</p>
                    ) : null}
                    {!message.deletedAt ? (
                      <div className="mt-1 hidden gap-2 group-hover:flex">
                        {EMOJIS.map((emoji) => (
                          <button key={emoji} type="button" className="text-sm" onClick={() => void react(message.id, emoji)}>{emoji}</button>
                        ))}
                        <button type="button" className="text-[11px] font-semibold text-[var(--text-muted)]" onClick={() => setReplyTo(message.id)}>Reply</button>
                        {message.senderId === me.id ? <button type="button" className="text-[11px] font-semibold text-[var(--text-muted)]" onClick={() => setEditing(message.id)}>Edit</button> : null}
                        {message.senderId === me.id || isAdmin ? <button type="button" className="text-[11px] font-semibold text-[var(--text-muted)]" onClick={() => void removeMessage(message.id)}>Delete</button> : null}
                        {isAdmin || selected.memberRole === "admin" ? <button type="button" className="text-[11px] font-semibold text-[var(--text-muted)]" onClick={() => void pin(message.id, !detail.pins.some((pin) => pin.id === message.id))}>Pin</button> : null}
                      </div>
                    ) : null}
                  </article>
                  );
                })}
              </div>
              <form onSubmit={(event) => void onSubmit(event)} className="border-t border-[var(--border)] p-3">
                {replyTo ? <p className="mb-2 text-xs text-[var(--text-muted)]">Replying <button type="button" onClick={() => setReplyTo(null)} className="font-semibold text-[var(--accent)]">Cancel</button></p> : null}
                <div className="flex items-end gap-2">
                  <button type="button" aria-label="Attach file" onClick={() => fileRef.current?.click()} className="rounded-lg border border-[var(--border)] p-2"><Plus className="size-4" /></button>
                  <input ref={fileRef} type="file" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void attach(file); event.target.value = ""; }} />
                  <textarea value={draft} onChange={(event) => onType(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void onSubmit(event); } }} rows={2} placeholder={`Message ${channelTitle(selected, names)}`} className="min-h-11 flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm outline-none" />
                  <button type="submit" disabled={busy} className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"><Send className="size-4" /> Send</button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--text-muted)]">Choose a channel or direct message.</div>
          )}
        </main>

        <aside className={`${section === "calls" ? "hidden" : pane === "info" ? "flex" : "hidden"} min-h-0 flex-col border-[var(--border)] ${section === "calls" ? "" : "xl:flex xl:border-l"}`}>
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-bold">Details</h2>
            <button type="button" className="text-xs font-semibold text-[var(--accent)] xl:hidden" onClick={() => setPane("thread")}>Close</button>
          </div>
          {selected ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Conversation</p>
                <p className="mt-1 font-semibold">{channelTitle(selected, names)}</p>
                <p className="text-xs text-[var(--text-secondary)]">{selected.visibility} · {selected.kind}</p>
                {selected.description ? <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{selected.description}</p> : null}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Members</p>
                <ul className="mt-2 space-y-1.5">
                  {detail.members.map((member) => (
                    <li key={member.userId} className="flex items-center justify-between gap-2">
                      <span className="truncate">{names[member.userId] ?? "Employee"}{member.role === "admin" ? " · admin" : ""}</span>
                      <span className={`size-2 rounded-full ${online(member.userId) ? "bg-emerald-500" : "bg-slate-300"}`} title={online(member.userId) ? "Online" : "Offline"} />
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"><Pin className="size-3" /> Pinned</p>
                {detail.pins.length === 0 ? <p className="mt-1 text-xs text-[var(--text-muted)]">Nothing pinned.</p> : null}
                <ul className="mt-2 space-y-2">
                  {detail.pins.map((pin) => (
                    <li key={pin.id} className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1.5 text-xs">{pin.body}</li>
                  ))}
                </ul>
              </div>
              {isAdmin && selected.kind === "channel" ? (
                <AdminChannel channel={selected} people={people} onDone={(message) => { setNotice(message); void refresh(); if (selected) void openChannel(selected.id, false); }} onError={setError} />
              ) : null}
            </div>
          ) : <p className="p-4 text-sm text-[var(--text-muted)]">Select a conversation to see members and pinned messages.</p>}
        </aside>
      </div>

      {dialog ? (
        <Dialog title={dialogTitle(dialog)} onClose={() => setDialog(null)}>
          {dialog === "dm" ? <PersonPicker people={people.filter((person) => person.id !== me.id)} onPick={(person) => void run(async () => { const result = await supabase.rpc("chat_open_dm", { other: person.id }); if (!result.error && result.data) await openChannel(String(result.data), false); return result; }, `Conversation with ${person.name} is open.`)} /> : null}
          {dialog === "channel" ? <ChannelForm onSubmit={(input) => void run(() => supabase.rpc("chat_create_channel", input), "Channel created.")} /> : null}
          {dialog === "group" || dialog === "meeting" ? (
            <GroupForm
              people={people.filter((person) => person.id !== me.id)}
              meeting={dialog === "meeting"}
              onSubmit={(title, ids) => void (async () => {
                const created = await supabase.rpc("chat_create_group", { title, members: ids });
                if (created.error || !created.data) {
                  setError(created.error?.message ?? "The group could not be created.");
                  return;
                }
                const channelId = String(created.data);
                await refresh();
                const channel: ConnectChannel = { id: channelId, kind: "group", visibility: "private", slug: null, name: title, description: null, unread: 0, peerId: null, memberRole: "admin" };
                setDialog(null);
                await openChannel(channelId, false);
                if (dialog === "meeting") await startCall("meeting", channel, ids.slice(0, 3));
              })()}
            />
          ) : null}
          {dialog === "team" ? <TeamForm onSubmit={(title, about, department) => void run(() => supabase.rpc("chat_create_team", { title, about, department }), "Team created.")} /> : null}
        </Dialog>
      ) : null}
    </div>
  );

  async function callBack(call: ConnectCall) {
    const channel = (boot?.channels ?? []).find((item) => item.id === call.channelId);
    if (!channel) {
      setError("That conversation is no longer available.");
      return;
    }
    setSection("chat");
    await openChannel(channel.id, false);
    const invitees = call.participants.map((person) => person.userId).filter((userId) => userId !== me.id).slice(0, 3);
    if (invitees.length === 0) return;
    await startCall(call.kind === "meeting" ? "meeting" : call.kind === "video" ? "video" : "audio", channel, call.kind === "meeting" ? invitees : invitees.slice(0, 1));
  }

  async function startMeeting(channel: ConnectChannel) {
    const invitees = detail.members.map((member) => member.userId).filter((userId) => userId !== me.id).slice(0, 3);
    if (invitees.length === 0) {
      setError("Add people to this group before starting a meeting.");
      return;
    }
    if (detail.members.length > 4) setNotice("Only the first 3 other people are invited. Larger meetings need a media server, which is not configured.");
    await startCall("meeting", channel, invitees);
  }

  async function pin(messageId: string, shouldPin: boolean) {
    const { error: rpcError } = await supabase.rpc("chat_pin_message", { message: messageId, should_pin: shouldPin });
    if (rpcError) setError(rpcError.message);
    else if (selected) await openChannel(selected.id, false);
  }

  async function loadEarlier(channelId: string) {
    const oldest = messages[0]?.createdAt;
    if (!oldest) return;
    const { data, error: rpcError } = await supabase.rpc("chat_messages", { target: channelId, before: oldest });
    if (rpcError) setError(rpcError.message);
    else {
      const older = parseMessages(data);
      setMessages((current) => [...older.filter((message) => !current.some((item) => item.id === message.id)), ...current]);
    }
  }
}

function ChannelGroup({ title, action, children }: { title: string; action?: () => void; children: ReactNode }) {
  return (
    <section>
      <div className="flex items-center justify-between px-2">
        <h2 className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">{title}</h2>
        {action ? <button type="button" aria-label={`Add ${title}`} onClick={action} className="text-[var(--text-muted)]"><Plus className="size-3.5" /></button> : null}
      </div>
      <div className="mt-1 space-y-0.5">{children}</div>
    </section>
  );
}

function ChannelButton({ channel, active, names, online, onClick }: { channel: ConnectChannel; active: boolean; names: Record<string, string>; online?: boolean; onClick: () => void }) {
  const Icon = channel.visibility === "announcement" ? Megaphone : channel.visibility === "private" || channel.kind !== "channel" ? Lock : Hash;
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${active ? "bg-[var(--bg-elevated)] font-semibold" : "hover:bg-[var(--bg-elevated)]"}`}>
      <Icon className="size-3.5 shrink-0 text-[var(--text-muted)]" />
      <span className="min-w-0 flex-1 truncate">{channelTitle(channel, names)}</span>
      {online ? <span className="size-1.5 rounded-full bg-emerald-500" /> : null}
      {channel.unread > 0 ? <span className="rounded-full bg-[var(--accent)] px-1.5 text-[10px] font-bold text-white">{channel.unread}</span> : null}
    </button>
  );
}

function channelTitle(channel: ConnectChannel, names: Record<string, string>) {
  if (channel.kind === "dm") return names[channel.peerId ?? ""] ?? channel.name ?? "Direct message";
  if (channel.kind === "channel") return `#${channel.slug ?? channel.name ?? "channel"}`;
  return channel.name ?? "Group";
}

function MessageSearch({
  supabase,
  hits,
  setHits,
  onPick,
}: {
  supabase: ReturnType<typeof createClient>;
  hits: { id: string; channelId: string; body: string; senderId: string }[];
  setHits: (hits: { id: string; channelId: string; body: string; senderId: string }[]) => void;
  onPick: (channelId: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <div className="border-b border-[var(--border)] px-3 py-2">
      <input
        value={value}
        placeholder="Search messages"
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          if (next.trim().length < 2) {
            setHits([]);
            return;
          }
          void supabase.rpc("chat_search", { query: next.trim() }).then(({ data, error }) => {
            if (!error) setHits(Array.isArray(data) ? data as { id: string; channelId: string; body: string; senderId: string }[] : []);
          });
        }}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-xs outline-none"
      />
      {hits.length > 0 ? (
        <ul className="mt-1 max-h-28 overflow-y-auto">
          {hits.map((hit) => (
            <li key={hit.id}><button type="button" className="block w-full truncate px-1 py-1 text-left text-xs hover:bg-[var(--bg-elevated)]" onClick={() => { onPick(hit.channelId); setHits([]); }}>{hit.body}</button></li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function AdminChannel({ channel, people, onDone, onError }: { channel: ConnectChannel; people: ConnectPerson[]; onDone: (message: string) => void; onError: (message: string) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [personId, setPersonId] = useState("");
  return (
    <div className="space-y-2 border-t border-[var(--border)] pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Admin</p>
      <select value={personId} onChange={(event) => setPersonId(event.target.value)} className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1.5 text-xs">
        <option value="">Add a member</option>
        {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold" onClick={() => void act(async () => personId ? supabase.rpc("chat_add_member", { target: channel.id, person: personId, as_admin: false }) : { error: { message: "Choose a person." } }, "Member added.")}>Add</button>
        <button type="button" className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold" onClick={() => void act(async () => personId ? supabase.rpc("chat_add_member", { target: channel.id, person: personId, as_admin: true }) : { error: { message: "Choose a person." } }, "Channel admin assigned.")}>Make admin</button>
        <button type="button" className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold" onClick={() => void act(async () => personId ? supabase.rpc("chat_remove_member", { target: channel.id, person: personId }) : { error: { message: "Choose a person." } }, "Member removed.")}>Remove</button>
        {channel.slug ? <button type="button" className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold" onClick={() => void act(() => supabase.rpc("chat_sync_channel", { target: channel.id }), "Matching staff were added.")}>Match department</button> : null}
        <button type="button" className="rounded-lg border border-rose-300 px-2 py-1 text-xs font-semibold text-rose-600" onClick={() => void act(() => supabase.rpc("chat_archive_channel", { target: channel.id }), "Channel removed from GG Connect.")}>Delete channel</button>
      </div>
    </div>
  );

  async function act(call: () => PromiseLike<{ error: { message: string } | null }>, success: string) {
    const result = await call();
    if (result.error) onError(result.error.message);
    else onDone(success);
  }
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-4 sm:items-center">
      <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose}><X className="size-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function PersonPicker({ people, onPick }: { people: ConnectPerson[]; onPick: (person: ConnectPerson) => void }) {
  const [q, setQ] = useState("");
  const list = people.filter((person) => person.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search employees" className="mb-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm" />
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {list.map((person) => (
          <li key={person.id}>
            <button type="button" onClick={() => onPick(person)} className="flex w-full flex-col rounded-lg px-2 py-2 text-left hover:bg-[var(--bg-elevated)]">
              <span className="text-sm font-semibold">{person.name}</span>
              <span className="text-[11px] text-[var(--text-muted)]">{person.positionCode ? getPositionLabel(person.positionCode) : person.jobTitle || person.department || person.role}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChannelForm({ onSubmit }: { onSubmit: (input: { title: string; channel_slug: string; channel_visibility: string; about: string }) => void }) {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [about, setAbout] = useState("");
  return (
    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); onSubmit({ title, channel_slug: slug, channel_visibility: visibility, about }); }}>
      <Field label="Name" value={title} onChange={setTitle} />
      <Field label="Slug" value={slug} onChange={setSlug} />
      <label className="block text-xs font-semibold">Type
        <select value={visibility} onChange={(event) => setVisibility(event.target.value)} className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-2 py-2 text-sm">
          <option value="public">Public</option>
          <option value="private">Private</option>
          <option value="announcement">Announcement</option>
        </select>
      </label>
      <Field label="Description" value={about} onChange={setAbout} />
      <button className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white">Create channel</button>
    </form>
  );
}

function GroupForm({ people, meeting, onSubmit }: { people: ConnectPerson[]; meeting: boolean; onSubmit: (title: string, ids: string[]) => void }) {
  const [title, setTitle] = useState(meeting ? "Meeting" : "");
  const [ids, setIds] = useState<string[]>([]);
  return (
    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); onSubmit(title, ids); }}>
      <Field label="Name" value={title} onChange={setTitle} />
      <p className="text-xs text-[var(--text-muted)]">{meeting ? "Choose up to 3 people. The meeting connects directly between browsers." : "Choose the people in this group."}</p>
      <ul className="max-h-52 space-y-1 overflow-y-auto">
        {people.map((person) => (
          <li key={person.id}>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ids.includes(person.id)}
                onChange={(event) => {
                  setIds((current) => {
                    if (!event.target.checked) return current.filter((id) => id !== person.id);
                    if (meeting && current.length >= 3) return current;
                    return [...current, person.id];
                  });
                }}
              />
              {person.name}
            </label>
          </li>
        ))}
      </ul>
      <button className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white">{meeting ? "Start meeting" : "Create group"}</button>
    </form>
  );
}

function TeamForm({ onSubmit }: { onSubmit: (title: string, about: string, department: string) => void }) {
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [department, setDepartment] = useState("");
  return (
    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); onSubmit(title, about, department); }}>
      <Field label="Team name" value={title} onChange={setTitle} />
      <Field label="Department label" value={department} onChange={setDepartment} />
      <Field label="Description" value={about} onChange={setAbout} />
      <button className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white">Create team</button>
    </form>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-xs font-semibold">{label}
      <input value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-2 text-sm font-normal" />
    </label>
  );
}

function EditBox({ initial, onSave, onCancel }: { initial: string; onSave: (value: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="mt-1 flex gap-2">
      <input value={value} onChange={(event) => setValue(event.target.value)} className="flex-1 rounded-lg border border-[var(--border)] px-2 py-1 text-sm" />
      <button type="button" className="text-xs font-semibold text-[var(--accent)]" onClick={() => onSave(value)}>Save</button>
      <button type="button" className="text-xs font-semibold" onClick={onCancel}>Cancel</button>
    </div>
  );
}

function Banner({ tone, text, onClose }: { tone: "bad" | "ok"; text: string; onClose: () => void }) {
  return (
    <p className={`mb-3 flex items-start justify-between gap-3 rounded-xl px-3 py-2 text-sm ${tone === "bad" ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"}`}>
      <span>{text}</span>
      <button type="button" aria-label="Dismiss" onClick={onClose}><X className="size-4" /></button>
    </p>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="rounded-lg border border-[var(--border)] p-2">{children}</button>;
}

function countReactions(message: ConnectMessage) {
  const map = new Map<string, number>();
  for (const reaction of message.reactions) map.set(reaction.emoji, (map.get(reaction.emoji) ?? 0) + 1);
  return [...map.entries()].map(([emoji, count]) => ({ emoji, count }));
}

function ringingFor(calls: ConnectCall[] | undefined, userId: string) {
  return (calls ?? []).find((call) =>
    (call.status === "ringing" || call.status === "active")
    && call.participants.some((person) => person.userId === userId && person.state === "ringing"),
  ) ?? null;
}

function toCall(row: Record<string, unknown>, participants: { user_id: string; state: string; joined_at?: string | null; left_at?: string | null }[]): ConnectCall {
  return {
    id: String(row.id),
    channelId: String(row.channel_id),
    kind: row.kind as ConnectCall["kind"],
    status: row.status as ConnectCall["status"],
    startedBy: String(row.started_by),
    startedAt: row.started_at ? String(row.started_at) : null,
    endedAt: row.ended_at ? String(row.ended_at) : null,
    createdAt: String(row.created_at),
    participants: participants.map((person) => ({
      userId: person.user_id,
      state: person.state,
      joinedAt: person.joined_at ? String(person.joined_at) : null,
      leftAt: person.left_at ? String(person.left_at) : null,
    })),
  };
}

async function openFile(supabase: ReturnType<typeof createClient>, path: string) {
  const { data, error } = await supabase.storage.from("gg-connect-files").createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return;
  window.open(data.signedUrl, "_blank", "noopener");
}

function callMedia(video: boolean): MediaStreamConstraints {
  return {
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video,
  };
}

function mediaError(cause: unknown, kind: "audio" | "video") {
  if (cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "PermissionDeniedError")) {
    return kind === "video"
      ? "Camera or microphone permission was blocked. Allow them in the browser to start the video call."
      : "Microphone permission was blocked. Allow the microphone in the browser to start the call.";
  }
  return cause instanceof Error ? cause.message : "The call could not start.";
}

function dialogTitle(dialog: "channel" | "dm" | "group" | "meeting" | "team") {
  if (dialog === "channel") return "New channel";
  if (dialog === "dm") return "New direct message";
  if (dialog === "group") return "New group";
  if (dialog === "meeting") return "New meeting";
  return "New team";
}
