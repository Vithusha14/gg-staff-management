"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  GraduationCap,
  Hash,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Phone,
  PhoneOff,
  Pin,
  Plus,
  Search,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { CallEventCard, CallLogLine, describeCall, isLiveCall, type LiveCallActions } from "@/components/connect/call-history";
import { CallHistory } from "@/components/connect/call-history-page";
import { ChatBubble } from "@/components/connect/chat-bubble";
import { ChatComposer, type ChatMentionPerson } from "@/components/connect/chat-composer";
import { ChatEditPanel } from "@/components/connect/chat-edit";
import { CHAT_LIKE, chatAttachmentBody, chatFileError, chatHandle, fileMime, sameChatGroup, setupMessage } from "@/lib/connect/chat-format";
import { MeetingChat, logMeetingEvent, type MeetingChatSummary } from "@/components/connect/meeting-chat";
import { callIceConfig, prepareMicrophone } from "@/lib/connect/call-audio";
import { CallRoom } from "@/components/connect/call-room";
import { IncomingCallCard } from "@/components/connect/incoming-call-card";
import { getPositionLabel } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/client";
import {
  connectNames,
  parseBootstrap,
  parseDetail,
  parseMessages,
  STUDENT_DESK_LABELS,
  studentChannelRpc,
  TEAM_FALLBACK_NAME,
  type ConnectBootstrap,
  type ConnectCall,
  type ConnectChannel,
  type ConnectDetail,
  type ConnectMessage,
  type ConnectPerson,
  type ConnectStudent,
  type StudentDesk,
} from "@/lib/connect/types";
import { flushCallRecordings } from "@/lib/connect/call-recorder";
import { RING_TIMEOUT_MS, forgetCall, rememberCall, rememberedCall } from "@/lib/connect/call-session";
import { callMedia, dropHandoff, pendingHandoff, takeHandoff } from "@/lib/connect/call-handoff";
import { findOngoingCall, ongoingPeers, useOngoingCall } from "@/lib/connect/ongoing-call";
import { dismissIncomingCall, liveTopic, restoreIncomingCall, useIncomingCall } from "@/lib/connect/incoming-calls";
import {
  armCallSound,
  askCallAlertsOnce,
  playMissedTone,
  previewCallSound,
  requestCallAlerts,
  setCallSoundEnabled,
  stopRingtone,
  useCallAlertsPending,
  useCallSound,
  useIncomingCallSignal,
  type OpenConnect,
} from "@/lib/connect/ringtone";
import { setCallPush, syncCallAlerts, testCallPush, useCallPush } from "@/lib/connect/push-client";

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
  initialChannelId = null,
}: {
  me: { id: string; name: string; role: string };
  isAdmin: boolean;
  setupNeeded: boolean;
  loadError: string | null;
  initial: ConnectBootstrap | null;
  initialChannelId?: string | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const isStudent = me.role === "student";
  const fallbackName = isStudent ? TEAM_FALLBACK_NAME : "Employee";
  const [boot, setBoot] = useState<ConnectBootstrap | null>(initial);
  const [chosenId, setChosenId] = useState<string | null>(initialChannelId);
  const [messages, setMessages] = useState<ConnectMessage[]>([]);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const refreshing = useRef<Promise<void> | null>(null);
  const refreshAgain = useRef(false);
  const [detail, setDetail] = useState<ConnectDetail>({ members: [], pins: [] });
  const [pane, setPane] = useState<"list" | "thread" | "info">(initialChannelId || isStudent ? "thread" : "list");
  const [section, setSection] = useState<"chat" | "calls" | "teams">("chat");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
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
  const [missed, setMissed] = useState<{ id: string; from: string; kind: ConnectCall["kind"] } | null>(null);
  const [answering, setAnswering] = useState(false);
  const namesRef = useRef<Record<string, string>>({});
  const { call: ringing, refresh: refreshIncoming } = useIncomingCall(me.id, !setupNeeded, {
    initial: ringingFor(initial?.calls, me.id),
    onMissed: (call) => {
      setMissed({ id: call.id, from: namesRef.current[call.startedBy] ?? (isStudent ? TEAM_FALLBACK_NAME : "Someone"), kind: call.kind });
      setHistoryTick((current) => current + 1);
    },
  });
  const [handoffId, setHandoffId] = useState<string | null>(() => (typeof window === "undefined" ? null : pendingHandoff(me.id)?.id ?? null));
  const incoming = live || answering || (handoffId && ringing?.id === handoffId) ? null : ringing;
  const [historyTick, setHistoryTick] = useState(0);
  const [callScope, setCallScope] = useState<"pending" | "yours" | "everyone" | "missing">("pending");
  const [recordsReady, setRecordsReady] = useState(false);
  const [moreCalls, setMoreCalls] = useState(false);
  const olderCalls = useRef<ConnectCall[]>([]);
  const [meetingChats, setMeetingChats] = useState<MeetingChatSummary[]>([]);
  const [meetingChatId, setMeetingChatId] = useState<string | null>(null);
  const [resuming, setResuming] = useState(true);
  const rejoining = useRef(false);
  const { call: ongoing, refresh: refreshOngoing, clear: clearOngoing } = useOngoingCall(me.id, !setupNeeded && !live && !answering);
  const callSound = useCallSound();
  const alertsPending = useCallAlertsPending();
  const callPush = useCallPush();
  const [answerId, setAnswerId] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [searchHits, setSearchHits] = useState<{ id: string; channelId: string; body: string; senderId: string }[]>([]);
  const [handles, setHandles] = useState<Record<string, string>>({});
  const [stars, setStars] = useState<string[]>([]);
  const typingTimer = useRef<number | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const openedRef = useRef<string | null>(null);
  const loadedRef = useRef<string | null>(null);
  const playedMissed = useRef<string | null>(null);
  const refreshedCall = useRef<string | null>(null);
  const knownChannels = useRef(new Set<string>());

  const people = useMemo(() => boot?.people ?? [], [boot]);
  const students = useMemo(() => boot?.students ?? [], [boot]);
  const names = useMemo(() => {
    const map = connectNames(boot);
    map[me.id] = map[me.id] ?? me.name;
    if (isStudent) {
      for (const call of boot?.calls ?? []) {
        for (const person of call.participants) map[person.userId] ??= TEAM_FALLBACK_NAME;
        map[call.startedBy] ??= TEAM_FALLBACK_NAME;
      }
      for (const person of live?.participants ?? []) map[person.userId] ??= TEAM_FALLBACK_NAME;
      for (const person of ongoing?.participants ?? []) map[person.userId] ??= TEAM_FALLBACK_NAME;
    }
    return map;
  }, [boot, me.id, me.name, isStudent, live?.participants, ongoing?.participants]);
  const mentionPeople = useMemo<ChatMentionPerson[]>(() => {
    const rows: ChatMentionPerson[] = people.map((person) => ({
      id: person.id,
      name: person.name,
      username: handles[person.id] ?? person.username ?? null,
    }));
    for (const student of students) {
      if (student.userId) rows.push({ id: student.userId, name: student.name, username: handles[student.userId] ?? null });
    }
    return rows;
  }, [people, students, handles]);
  const presence = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of boot?.presence ?? []) map[row.userId] = row.lastSeenAt;
    return { ...map, ...livePresence };
  }, [boot, livePresence]);
  const selectedId = chosenId ?? boot?.channels.find((channel) => channel.slug === "general")?.id ?? boot?.channels[0]?.id ?? null;

  async function loadHistory() {
    const paged = await supabase.rpc("chat_call_history_page", { before: null, page_size: 100 });
    if (!paged.error && paged.data && typeof paged.data === "object") {
      const payload = paged.data as { calls?: unknown; everyone?: boolean };
      const calls = parseBootstrap({ calls: payload.calls }).calls;
      setCallScope(payload.everyone ? "everyone" : "yours");
      setRecordsReady(true);
      if (!olderCalls.current.length) setMoreCalls(calls.length === 100);
      const fresh = new Set(calls.map((call) => call.id));
      return [...calls, ...olderCalls.current.filter((call) => !fresh.has(call.id))];
    }
    const history = await supabase.rpc("chat_call_history");
    if (history.error || !history.data || typeof history.data !== "object") {
      if (/chat_call_history|schema cache|PGRST202|42883/i.test(history.error?.message ?? "")) setCallScope("missing");
      return null;
    }
    const payload = history.data as { calls?: unknown; everyone?: boolean };
    setCallScope(payload.everyone ? "everyone" : "yours");
    return parseBootstrap({ calls: payload.calls }).calls;
  }

  async function loadMoreCalls() {
    const current = boot?.calls ?? [];
    const oldest = current[current.length - 1]?.createdAt;
    if (!oldest) return;
    const { data, error: rpcError } = await supabase.rpc("chat_call_history_page", { before: oldest, page_size: 100 });
    if (rpcError || !data) {
      setError(rpcError?.message ?? "Older calls could not be loaded.");
      return;
    }
    const calls = parseBootstrap({ calls: (data as { calls?: unknown }).calls }).calls;
    olderCalls.current = [...olderCalls.current, ...calls];
    setMoreCalls(calls.length === 100);
    setBoot((value) => (value ? { ...value, calls: [...value.calls, ...calls] } : value));
  }

  function refresh() {
    if (refreshing.current) {
      refreshAgain.current = true;
      return refreshing.current;
    }
    refreshing.current = (async () => {
      try {
        do {
          refreshAgain.current = false;
          await reload();
        } while (refreshAgain.current);
      } finally {
        refreshing.current = null;
      }
    })();
    return refreshing.current;
  }

  async function reload() {
    const [{ data, error: rpcError }, history] = await Promise.all([supabase.rpc("chat_bootstrap"), loadHistory()]);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const next = parseBootstrap(data);
    if (history) next.calls = history;
    setBoot(next);
    const visible = new Set(next.channels.map((channel) => channel.id));
    const current = selectedIdRef.current;
    if (current && !visible.has(current) && knownChannels.current.has(current)) {
      setChosenId(null);
      setMessages([]);
      setDetail({ members: [], pins: [] });
      setReplyTo(null);
      setEditing(null);
      setDraft("");
      setPendingFile(null);
      setPane(isStudent ? "thread" : "list");
      setNotice("That conversation is no longer available to you.");
    }
    setSearchHits((hits) => (hits.some((hit) => !visible.has(hit.channelId)) ? hits.filter((hit) => visible.has(hit.channelId)) : hits));
    refreshIncoming();
    if (isStudent && current && visible.has(current)) {
      const detailRes = await supabase.rpc("chat_channel_detail", { target: current });
      if (!detailRes.error && selectedIdRef.current === current) setDetail(parseDetail(detailRes.data));
    }
  }

  async function openStudent(student: ConnectStudent) {
    if (student.channelId && boot?.channels.some((channel) => channel.id === student.channelId)) {
      await openChannel(student.channelId);
      return;
    }
    await openDesk(student.leadId, student.desk);
  }

  async function openDesk(leadId: string, desk?: StudentDesk) {
    const existing = boot?.channels.find((channel) => channel.kind === "student" && channel.leadId === leadId && (channel.desk ?? "counsellor") === (desk ?? "counsellor"));
    if (existing) {
      await openChannel(existing.id);
      return;
    }
    const rpc = studentChannelRpc(leadId, desk);
    const { data, error: rpcError } = await supabase.rpc(rpc.name, rpc.args);
    if (rpcError || !data) {
      setError(rpcError?.message ?? "That student conversation could not be opened.");
      void refresh();
      return;
    }
    await refresh();
    await openChannel(String(data));
  }

  function openMeetingChat(callId: string) {
    setMeetingChatId(callId);
    setSection("chat");
    setPane("thread");
  }

  async function loadChannel(channelId: string) {
    void supabase.rpc("chat_mark_read", { target: channelId }).then(() => undefined);
    const [messageRes, detailRes, starRes, handleRes] = await Promise.all([
      supabase.rpc("chat_messages", { target: channelId, before: null }),
      supabase.rpc("chat_channel_detail", { target: channelId }),
      supabase.rpc("chat_starred_messages", { target: channelId }),
      supabase.rpc("chat_people_handles"),
    ]);
    if (!handleRes.error && handleRes.data && typeof handleRes.data === "object") {
      setHandles(handleRes.data as Record<string, string>);
    }
    if (!starRes.error && Array.isArray(starRes.data)) setStars(starRes.data.map(String));
    if (selectedIdRef.current !== channelId) return;
    if (messageRes.error) {
      setError(messageRes.error.message);
      if (loadedRef.current !== channelId) setMessages([]);
      void refresh();
    } else setMessages(parseMessages(messageRes.data));
    loadedRef.current = channelId;
    if (!detailRes.error) setDetail(parseDetail(detailRes.data));
    setLoadedId(channelId);
    setBoot((current) =>
      current?.channels.some((channel) => channel.id === channelId && channel.unread)
        ? { ...current, channels: current.channels.map((channel) => (channel.id === channelId ? { ...channel, unread: 0 } : channel)) }
        : current,
    );
  }

  async function openChannel(channelId: string, mobile = true) {
    setMeetingChatId(null);
    selectedIdRef.current = channelId;
    setChosenId(channelId);
    setSection("chat");
    if (mobile) setPane("thread");
    setReplyTo(null);
    setEditing(null);
    setPendingFile(null);
    openedRef.current = channelId;
    await loadChannel(channelId);
  }

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    knownChannels.current = new Set((boot?.channels ?? []).map((channel) => channel.id));
  }, [boot]);

  useEffect(() => {
    if (!selectedId || setupNeeded) return;
    if (openedRef.current === selectedId) return;
    openedRef.current = selectedId;
    void loadChannel(selectedId);
    return () => {
      if (openedRef.current === selectedId) openedRef.current = null;
    };
    // loadChannel only reads the selected conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, setupNeeded, supabase]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (setupNeeded) return;
    void supabase.rpc("chat_people_handles").then(({ data, error: rpcError }) => {
      if (!rpcError && data && typeof data === "object") setHandles(data as Record<string, string>);
    });
  }, [setupNeeded, supabase]);

  useEffect(() => {
    namesRef.current = names;
  }, [names]);

  useEffect(() => {
    armCallSound();
  }, []);

  useEffect(() => {
    // The first load follows the stale call cleanup below.
    if (setupNeeded || historyTick === 0) return;
    let cancelled = false;
    void Promise.resolve().then(loadHistory).then((calls) => {
      if (cancelled || !calls) return;
      setBoot((current) => (current ? { ...current, calls } : current));
    });
    return () => {
      cancelled = true;
    };
    // loadHistory only reads the signed-in user's calls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupNeeded, supabase, historyTick]);

  useEffect(() => {
    if (setupNeeded || isStudent) return;
    let cancelled = false;
    const load = () => {
      void supabase.rpc("chat_meeting_chats").then(({ data, error: rpcError }) => {
        if (!cancelled && !rpcError && Array.isArray(data)) setMeetingChats(data as MeetingChatSummary[]);
      });
    };
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 30_000);
    window.addEventListener("gg-meeting-chat-changed", load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("gg-meeting-chat-changed", load);
    };
  }, [setupNeeded, isStudent, supabase, historyTick, live?.id]);

  useEffect(() => {
    if (!setupNeeded) void callIceConfig();
  }, [setupNeeded]);

  useEffect(() => {
    let timer = 0;
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHistoryTick((current) => current + 1), 1500);
    };
    window.addEventListener("gg-call-records-changed", changed);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("gg-call-records-changed", changed);
    };
  }, []);

  const callerName = incoming ? names[incoming.startedBy] ?? (isStudent ? TEAM_FALLBACK_NAME : "Someone") : "";
  useIncomingCallSignal(incoming, callerName);

  useEffect(() => {
    if (live || answering) stopRingtone();
  }, [live, answering]);

  useEffect(() => {
    if (!incoming || refreshedCall.current === incoming.id) return;
    refreshedCall.current = incoming.id;
    if (!names[incoming.startedBy] || !knownChannels.current.has(incoming.channelId)) void refresh();
    // refresh only reloads the signed-in user's GG Connect data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming, names]);

  useEffect(() => {
    if (!missed || !callSound || playedMissed.current === missed.id) return;
    playedMissed.current = missed.id;
    playMissedTone();
  }, [missed, callSound]);

  useEffect(() => {
    if (setupNeeded) return;
    const beat = () => {
      void supabase.from("chat_presence").upsert({ user_id: me.id, last_seen_at: new Date().toISOString() }).then(() => undefined);
    };
    const canBeat = !isStudent || (initial?.students.length ?? 0) > 0;
    if (canBeat) beat();
    const timer = window.setInterval(() => {
      if (canBeat) beat();
    }, 20000);
    // Reassignment is not broadcast, so access is rechecked periodically.
    let lastRefresh = Date.now();
    const refreshNow = () => {
      lastRefresh = Date.now();
      void refresh();
    };
    const accessTimer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !streamRef.current) refreshNow();
    }, 45000);
    const onFocus = () => {
      if (!streamRef.current && Date.now() - lastRefresh > 15000) refreshNow();
    };
    window.addEventListener("focus", onFocus);
    let messageTimer = 0;
    const channel = supabase
      .channel(liveTopic(`gg-connect-${me.id}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, () => {
        window.clearTimeout(messageTimer);
        messageTimer = window.setTimeout(() => {
          const current = selectedIdRef.current;
          if (current) void supabase.rpc("chat_messages", { target: current, before: null }).then(({ data }) => {
            if (data && selectedIdRef.current === current) setMessages(parseMessages(data));
          });
          refreshNow();
        }, 300);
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
          if (!data) {
            void refresh();
            return;
          }
          const { data: participants } = await supabase.from("chat_call_participants").select("user_id, state, joined_at, left_at").eq("call_id", row.call_id);
          const call = toCall(data, participants ?? []);
          if (row.state === "missed") {
            setMissed((current) => (current?.id === call.id ? current : { id: call.id, from: namesRef.current[call.startedBy] ?? (isStudent ? TEAM_FALLBACK_NAME : "Someone"), kind: call.kind }));
          }
          if (row.state === "declined" || row.state === "left" || call.status === "ended" || call.status === "missed" || call.status === "declined") {
            setHistoryTick((current) => current + 1);
          }
          setLive((current) => (current && current.id === call.id ? { ...current, startedAt: call.startedAt, participants: call.participants, kind: call.kind } : current));
        });
      })
      .subscribe();
    return () => {
      window.clearInterval(timer);
      window.clearInterval(accessTimer);
      window.clearTimeout(messageTimer);
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(channel);
    };
    // The subscription follows the signed-in user for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, setupNeeded]);

  async function rejoinCall(target: ConnectCall) {
    if (rejoining.current || live) return;
    rejoining.current = true;
    setAnswering(true);
    try {
      await openLiveCall(target);
    } finally {
      rejoining.current = false;
      setAnswering(false);
    }
  }

  async function openLiveCall(target: ConnectCall) {
    const call = await findOngoingCall(me.id);
    if (call === undefined) {
      setError("The call could not be checked. Try again.");
      return;
    }
    if (!call || call.id !== target.id) {
      forgetCall(me.id);
      clearOngoing();
      setNotice("That call has already ended.");
      setHistoryTick((current) => current + 1);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support calls.");
      return;
    }
    rememberCall(me.id, call.id);
    void supabase.rpc("chat_call_heartbeat", { target: call.id }).then(() => undefined);
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia(callMedia(call.kind === "video"));
    } catch {
      try {
        media = await navigator.mediaDevices.getUserMedia(callMedia(false));
      } catch (cause) {
        setError(mediaError(cause, "audio"));
        return;
      }
    }
    prepareMicrophone(media);
    setError(null);
    dismissIncomingCall(call.id);
    if (call.kind === "meeting") logMeetingEvent(call.id, "reconnected");
    setStream(media);
    setSection("chat");
    setPane("thread");
    setChosenId(call.channelId);
    setLive({
      id: call.id,
      kind: call.kind,
      channelId: call.channelId,
      startedBy: call.startedBy,
      startedAt: call.startedAt,
      placeCall: call.startedBy === me.id,
      openedAt: call.createdAt,
      participants: call.participants,
    });
  }

  useEffect(() => {
    if (setupNeeded) return;
    let cancelled = false;
    void (async () => {
      try {
        const saved = rememberedCall(me.id);
        try {
          if (saved) await supabase.rpc("chat_call_heartbeat", { target: saved });
          await supabase.rpc("chat_close_stale_calls");
        } finally {
          if (!cancelled) setHistoryTick((current) => current + 1);
        }
        if (cancelled) return;
        if (!saved) return;
        const call = await findOngoingCall(me.id);
        if (cancelled || call === undefined) return;
        if (!call || call.id !== saved) {
          forgetCall(me.id);
          return;
        }
        await rejoinCall(call);
      } finally {
        if (!cancelled) setResuming(false);
      }
    })();
    return () => {
      cancelled = true;
      setResuming(true);
    };
    // A call left open by a page refresh is picked up once when the page loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, setupNeeded]);

  const ongoingKey = ongoing ? `${ongoing.id}:${ongoing.status}` : null;
  const lastOngoing = useRef<string | null>(null);
  useEffect(() => {
    if (lastOngoing.current === ongoingKey) return;
    lastOngoing.current = ongoingKey;
    setHistoryTick((current) => current + 1);
  }, [ongoingKey]);

  useEffect(() => {
    streamRef.current = stream;
  }, [stream]);
  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    setStream(null);
    setLive(null);
  }, []);

  useEffect(() => {
    if (!live?.id || setupNeeded) return;
    const callId = live.id;
    let cancelled = false;
    let ringBase: number | null = null;
    let missedSeen = 0;
    let pulling = false;
    let pullAgain = false;
    let settled = false;
    async function pull() {
      if (pulling) {
        pullAgain = true;
        return;
      }
      pulling = true;
      try {
        do {
          pullAgain = false;
          await read();
        } while (pullAgain && !cancelled);
      } finally {
        pulling = false;
      }
    }
    async function read() {
      const [{ data, error: readError }, { data: participants, error: peopleError }] = await Promise.all([
        supabase.from("chat_calls").select("id, channel_id, kind, status, started_by, started_at, ended_at, created_at").eq("id", callId).maybeSingle(),
        supabase.from("chat_call_participants").select("user_id, state, joined_at, left_at").eq("call_id", callId),
      ]);
      if (cancelled || readError || peopleError) return;
      if (!data) {
        forgetCall(me.id);
        setStream((current) => {
          current?.getTracks().forEach((track) => track.stop());
          return null;
        });
        setLive(null);
        setHistoryTick((current) => current + 1);
        void refresh();
        return;
      }
      const call = toCall(data, participants ?? []);
      const mine = call.participants.find((person) => person.userId === me.id);
      const ringLimit = RING_TIMEOUT_MS[call.kind === "meeting" ? "meeting" : "call"];
      if (ringBase === null) {
        const age = Date.now() - new Date(call.createdAt).getTime();
        // A large gap usually means the device clock is off.
        ringBase = Date.now() - (age > 0 && age < ringLimit ? age : 0);
      }
      const rang = Date.now() - ringBase;
      if (call.startedBy === me.id && mine?.state === "joined" && (call.status === "ringing" || call.status === "active") && rang > ringLimit && call.participants.some((person) => person.state === "ringing")) {
        await supabase.rpc("chat_call_heartbeat", { target: callId });
        if (cancelled) return;
        // Older database setups have no ring timeout, so the caller ends the call.
        if (call.status === "ringing" && rang > ringLimit + 5000) {
          const { data: latest } = await supabase.from("chat_calls").select("status").eq("id", callId).maybeSingle();
          if (cancelled) return;
          if (latest?.status === "ringing") await supabase.rpc("chat_end_call", { target: callId, everyone: true });
        }
      }
      const missedCount = call.participants.filter((person) => person.state === "missed").length;
      if (missedCount > missedSeen) {
        missedSeen = missedCount;
        syncCallAlerts(callId);
      }
      if (call.status === "ended" || call.status === "missed" || call.status === "declined" || (mine && mine.state !== "joined")) {
        if (call.status === "missed" && call.startedBy === me.id && rang >= ringLimit - 2000) setNotice("No answer. The call was saved as missed.");
        forgetCall(me.id);
        await flushCallRecordings();
        setStream((current) => {
          current?.getTracks().forEach((track) => track.stop());
          return null;
        });
        setLive(null);
        setHistoryTick((current) => current + 1);
        return;
      }
      settled = call.status === "active" && !call.participants.some((person) => person.state === "ringing");
      setLive((current) => {
        if (!current || current.id !== callId) return current;
        const same = current.startedAt === call.startedAt && current.kind === call.kind
          && current.participants.length === call.participants.length
          && call.participants.every((person) => current.participants.some((item) => item.userId === person.userId && item.state === person.state));
        return same ? current : { ...current, startedAt: call.startedAt, participants: call.participants, kind: call.kind };
      });
    }
    void pull();
    let polls = 0;
    const timer = window.setInterval(() => {
      polls += 1;
      if (!settled || polls % 3 === 0) void pull();
    }, 1500);
    const heartbeat = () => {
      rememberCall(me.id, callId);
      void supabase.rpc("chat_call_heartbeat", { target: callId }).then(() => undefined);
    };
    heartbeat();
    const beatTimer = window.setInterval(heartbeat, 10000);
    const channel = supabase
      .channel(liveTopic(`gg-live-call-${callId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_call_participants", filter: `call_id=eq.${callId}` }, () => void pull())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_calls", filter: `id=eq.${callId}` }, () => void pull())
      .subscribe();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearInterval(beatTimer);
      void supabase.removeChannel(channel);
    };
    // refresh only reads the signed-in user's latest access.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.id, setupNeeded, supabase]);

  useEffect(() => {
    if (!selectedId || setupNeeded) return;
    const channel = supabase
      .channel(liveTopic(`gg-typing-${selectedId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_typing", filter: `channel_id=eq.${selectedId}` }, () => {
        void supabase.from("chat_typing").select("user_id, updated_at").eq("channel_id", selectedId).then(({ data }) => {
          const fresh = (data ?? [])
            .filter((row) => row.user_id !== me.id && Date.now() - new Date(String(row.updated_at)).getTime() < 4000)
            .map((row) => namesRef.current[String(row.user_id)] ?? (isStudent ? TEAM_FALLBACK_NAME : "Someone"));
          setTyping(fresh);
        });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [selectedId, setupNeeded, supabase, me.id, isStudent]);

  const channels = boot?.channels ?? [];
  const selected = channels.find((channel) => channel.id === selectedId) ?? null;
  const filtered = channels.filter((channel) => {
    const title = channelTitle(channel, names).toLowerCase();
    return title.includes(query.trim().toLowerCase());
  });
  const channelList = filtered.filter((channel) => channel.kind === "channel");
  const directList = filtered.filter((channel) => channel.kind === "dm");
  const groupList = filtered.filter((channel) => channel.kind === "group");
  const shownMeetingChats = meetingChats.filter((chat) => chat.title.toLowerCase().includes(query.trim().toLowerCase()));
  const studentList = isStudent ? [] : students.filter((student) => student.name.toLowerCase().includes(query.trim().toLowerCase()));
  const titleOf = (channel: ConnectChannel) => {
    if (!isStudent || channel.kind !== "student") return channelTitle(channel, names);
    if (channel.desk === "hr" || channel.desk === "admin") {
      const label = STUDENT_DESK_LABELS[channel.desk];
      return channel.peerId && names[channel.peerId] ? `${label} · ${names[channel.peerId]}` : `${label} team`;
    }
    return names[channel.peerId ?? ""] ?? TEAM_FALLBACK_NAME;
  };
  const studentDesks = isStudent ? students[0]?.desks ?? [] : [];
  const selectedContacts = selected?.contactIds ?? people.map((person) => person.id);
  const deskLabel = STUDENT_DESK_LABELS[selected?.desk ?? "counsellor"];
  const showDeskTabs = selected?.kind === "student" && Boolean(selected.leadId && selected.desk) && (isStudent ? studentDesks.length > 1 : isAdmin);
  const deskTabs: StudentDesk[] = isStudent
    ? studentDesks.map((item) => item.desk)
    : (["admin", "counsellor", "hr"] as StudentDesk[]).filter((desk) => desk !== "hr" || people.some((person) => person.role === "hr_manager"));

  async function send(text: string) {
    if (!selected) return;
    const file = pendingFile;
    if (!text && !file) return;
    setBusy(true);
    let attachment: { path: string; name: string; mime: string; size: number } | null = null;
    if (file) {
      const mime = fileMime(file);
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
      const path = `${selected.id}/${me.id}/${crypto.randomUUID()}-${safe}`;
      const uploaded = await supabase.storage.from("gg-connect-files").upload(path, file, { contentType: mime, upsert: false });
      if (uploaded.error) {
        setBusy(false);
        setError(setupMessage(uploaded.error.message));
        return;
      }
      attachment = { path, name: file.name, mime, size: file.size };
    }
    const { error: rpcError } = await supabase.rpc("chat_send_message", {
      target: selected.id,
      content: chatAttachmentBody(text, file),
      reply: replyTo,
      attachment,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      void refresh();
      return;
    }
    setDraft("");
    setPendingFile(null);
    setReplyTo(null);
    await openChannel(selected.id, false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await send(draft.trim());
  }

  function onType(value: string) {
    setDraft(value);
    if (!selected) return;
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      void supabase.from("chat_typing").upsert({ channel_id: selected.id, user_id: me.id, updated_at: new Date().toISOString() }).then(() => undefined);
    }, 400);
  }

  function attach(file: File) {
    const fileProblem = chatFileError(file);
    if (fileProblem) {
      setError(fileProblem);
      return;
    }
    setError(null);
    setPendingFile(file);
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

  function stopStream() {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
  }

  async function startCall(kind: "audio" | "video" | "meeting", channel: ConnectChannel, invitees: string[], meeting?: { title: string; agenda: string }) {
    if (startingRef.current || live) return;
    startingRef.current = true;
    setStarting(true);
    void callIceConfig();
    try {
      await placeNewCall(kind, channel, invitees, meeting);
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }

  async function placeNewCall(kind: "audio" | "video" | "meeting", channel: ConnectChannel, invitees: string[], meeting?: { title: string; agenda: string }) {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support calls.");
      return;
    }
    requestCallAlerts();
    if (ongoing) {
      setError("You already have a call in progress. Rejoin it or end it before starting another.");
      refreshOngoing();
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
    prepareMicrophone(media);
    // The database chooses who rings on a student conversation.
    const requested = channel.kind === "student" ? [] : invitees;
    const args = { target: channel.id, call_kind: kind, invitees: requested };
    let { data, error: rpcError } = await supabase.rpc("chat_start_call", args);
    if (rpcError && /current call|already a call/i.test(rpcError.message)) {
      await supabase.rpc("chat_close_stale_calls");
      ({ data, error: rpcError } = await supabase.rpc("chat_start_call", args));
    }
    if (rpcError || !data) {
      media.getTracks().forEach((track) => track.stop());
      if (rpcError && /current call/i.test(rpcError.message)) {
        const { data: waiting } = await supabase.from("chat_call_participants").select("call_id").eq("user_id", me.id).eq("state", "ringing");
        (waiting ?? []).forEach((row) => restoreIncomingCall(String(row.call_id)));
        refreshOngoing();
        refreshIncoming();
        setHistoryTick((current) => current + 1);
        setError("You already have a call in progress. Rejoin it or end it before starting another.");
        return;
      }
      if (rpcError && /already a call/i.test(rpcError.message)) setHistoryTick((current) => current + 1);
      setError(rpcError?.message ?? "The call could not be started.");
      return;
    }
    if (kind === "meeting") {
      await supabase.rpc("chat_set_meeting_details", { target: String(data), title: meeting?.title ?? channel.name ?? "Meeting", agenda: meeting?.agenda ?? "" });
    }
    syncCallAlerts(String(data));
    setMeetingChatId(null);
    setStream(media);
    setPane("thread");
    dismissIncomingCall(String(data));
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

  async function acceptCall(target?: Pick<ConnectCall, "id" | "channelId" | "startedBy" | "kind" | "createdAt">, prepared?: Promise<MediaStream>) {
    const call = target ?? incoming;
    if (!call || live || answering) return false;
    if (ongoing && ongoing.id !== call.id) {
      setError("End your current call before answering another.");
      return false;
    }
    stopRingtone();
    dismissIncomingCall(call.id);
    setAnswering(true);
    void callIceConfig();
    const fail = (message: string, retry: boolean) => {
      setError(message);
      setAnswering(false);
      if (retry) restoreIncomingCall(call.id);
      return true;
    };
    let media: MediaStream;
    try {
      media = await (prepared ?? navigator.mediaDevices.getUserMedia(callMedia(call.kind === "video")));
    } catch (cause) {
      if (call.kind !== "video") return fail(mediaError(cause, "audio"), true);
      try {
        media = await navigator.mediaDevices.getUserMedia(callMedia(false));
        setNotice("Your camera is unavailable, so you joined this video call with audio only.");
      } catch (audioCause) {
        return fail(mediaError(audioCause, "audio"), true);
      }
    }
    if (media.getAudioTracks().length === 0) {
      media.getTracks().forEach((track) => track.stop());
      return fail("The microphone did not start, so the other person would not hear you. Allow the microphone and accept again.", true);
    }
    prepareMicrophone(media);
    const { error: rpcError } = await supabase.rpc("chat_respond_call", { target: call.id, accept: true });
    if (rpcError) {
      media.getTracks().forEach((track) => track.stop());
      return fail(rpcError.message, false);
    }
    // A one-to-one call opens at once; the live call check fills in the exact details.
    const [{ data: callRow }, { data: joined }] = call.kind === "meeting"
      ? await Promise.all([
          supabase.from("chat_calls").select("started_at").eq("id", call.id).maybeSingle(),
          supabase.from("chat_call_participants").select("user_id, state").eq("call_id", call.id),
        ])
      : [{ data: null }, { data: null }];
    stopRingtone();
    setMeetingChatId(null);
    setStream(media);
    setSection("chat");
    setPane("thread");
    if (knownChannels.current.has(call.channelId)) setChosenId(call.channelId);
    setLive({
      id: call.id,
      kind: call.kind,
      channelId: call.channelId,
      startedBy: call.startedBy,
      startedAt: callRow?.started_at ? String(callRow.started_at) : new Date().toISOString(),
      placeCall: false,
      openedAt: call.createdAt,
      participants: joined
        ? joined.map((person) => ({ userId: String(person.user_id), state: String(person.state) }))
        : [{ userId: me.id, state: "joined" }, { userId: call.startedBy, state: "joined" }],
    });
    setAnswering(false);
    return true;
  }

  useEffect(() => {
    if (setupNeeded || !pendingHandoff(me.id)) return;
    const timer = window.setTimeout(() => {
      const handoff = takeHandoff(me.id);
      if (!handoff) return;
      void acceptCall(handoff.call, handoff.media).then((started) => {
        if (!started) dropHandoff(handoff);
        setHandoffId(null);
      });
    }, 0);
    return () => window.clearTimeout(timer);
    // A call accepted from another portal page is answered once here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, setupNeeded]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      const requested = url.searchParams.get("answer");
      if (!requested) return;
      url.searchParams.delete("answer");
      window.history.replaceState(window.history.state, "", url);
      setAnswerId(requested);
    }, 0);
    const fromAlert = (event: Event) => {
      const { channelId, answer } = (event as CustomEvent<OpenConnect>).detail ?? {};
      if (channelId && knownChannels.current.has(channelId)) {
        setChosenId(channelId);
        setSection("chat");
        setPane("thread");
      }
      if (answer) setAnswerId(answer);
    };
    window.addEventListener("gg-connect-alert", fromAlert);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("gg-connect-alert", fromAlert);
    };
  }, []);

  useEffect(() => {
    if (!answerId || ringing?.id !== answerId || resuming) return;
    const call = ringing;
    const timer = window.setTimeout(() => {
      setAnswerId(null);
      void acceptCall(call);
    }, 0);
    return () => window.clearTimeout(timer);
    // Answers once when the Answer button on a call notification opened this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerId, ringing?.id, resuming]);

  async function declineCall() {
    if (!incoming) return;
    const id = incoming.id;
    stopRingtone();
    dismissIncomingCall(id);
    await supabase.rpc("chat_respond_call", { target: id, accept: false });
    setHistoryTick((current) => current + 1);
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
    const callId = live.id;
    forgetCall(me.id);
    await flushCallRecordings();
    stopStream();
    await supabase.rpc("chat_end_call", { target: callId, everyone });
    syncCallAlerts(callId);
    setLive(null);
    setHistoryTick((current) => current + 1);
  }

  async function endOngoingCall(call: ConnectCall) {
    forgetCall(me.id);
    const { error: rpcError } = await supabase.rpc("chat_end_call", { target: call.id, everyone: false });
    if (rpcError) {
      setError(rpcError.message);
      refreshOngoing();
      return;
    }
    syncCallAlerts(call.id);
    clearOngoing();
    setError(null);
    setNotice(call.kind === "meeting" ? "You left the meeting." : "Call ended.");
    setHistoryTick((current) => current + 1);
    void refresh();
  }

  const liveActions: LiveCallActions = {
    onRejoin: (call) => void rejoinCall(call),
    onEnd: (call) => void endOngoingCall(call),
    onAnswer: (call) => void acceptCall(call),
    onMeetingChat: isStudent ? undefined : (call) => openMeetingChat(call.id),
  };
  const roles: Record<string, string> = {};
  for (const person of people) if (person.role) roles[person.id] = person.role;
  for (const student of students) if (student.userId) roles[student.userId] ??= "student";
  roles[me.id] = me.role;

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
  const storedCalls = boot?.calls ?? [];
  const calls = ongoing
    ? storedCalls.some((call) => call.id === ongoing.id)
      ? storedCalls.map((call) => (call.id === ongoing.id ? { ...call, ...ongoing } : call))
      : [ongoing, ...storedCalls]
    : storedCalls;
  const ongoingFacts = ongoing ? describeCall(ongoing, me.id, names, now) : null;
  const ongoingWith = ongoing ? ongoingPeers(ongoing, me.id).map((id) => names[id] ?? fallbackName).join(", ") : "";
  const ongoingChannel = ongoing ? channels.find((channel) => channel.id === ongoing.channelId) : undefined;
  const threadLoading = Boolean(selectedId) && loadedId !== selectedId;
  const threadItems = [
    ...messages.map((message) => ({ kind: "message" as const, at: message.createdAt, message, call: null as ConnectCall | null })),
    ...calls.filter((call) => call.channelId === selectedId).map((call) => ({ kind: "call" as const, at: call.createdAt, message: null as ConnectMessage | null, call })),
  ].sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime());

  return (
    <div className="text-[var(--text-primary)]" onClickCapture={askCallAlertsOnce}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">{isStudent ? "Student portal" : "Workspace"}</p>
          <h1 className="text-2xl font-bold">GG Connect</h1>
          <div className="mt-2 flex gap-1">
            {(isStudent ? (["chat", "calls"] as const) : (["chat", "calls", "teams"] as const)).map((item) => (
              <button key={item} type="button" onClick={() => { setSection(item); setPane("list"); }} className={`rounded-full px-3 py-1 text-xs font-semibold ${section === item ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"}`}>
                {item === "chat" ? "Chat" : item === "calls" ? "Calls" : "Teams"}
                {item === "calls" && calls.some(isLiveCall) ? <span aria-label="Call in progress" className="ml-1.5 inline-block size-2 animate-pulse rounded-full bg-emerald-500" /> : null}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {alertsPending ? (
            <button type="button" onClick={requestCallAlerts} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]">
              <Bell className="size-3.5" /> Enable call alerts
            </button>
          ) : null}
          {!alertsPending && (callPush === "on" || callPush === "off") ? (
            <button
              type="button"
              aria-pressed={callPush === "on"}
              title={callPush === "on" ? "Calls ring on this device even when the portal is closed." : "Calls only ring while the portal is open."}
              onClick={() => void setCallPush(callPush !== "on")}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold"
            >
              {callPush === "on" ? <BellRing className="size-3.5" /> : <BellOff className="size-3.5" />}
              {callPush === "on" ? "Call alerts on" : "Call alerts off"}
            </button>
          ) : null}
          {callPush === "on" ? (
            <button
              type="button"
              title="Send a sample call alert to this device"
              onClick={() => void testCallPush().then((ok) => (ok ? setNotice("A test alert was sent to this device.") : setError("The test alert could not be sent. Turn call alerts off and on again.")))}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold"
            >
              Test alert
            </button>
          ) : null}
          {callPush === "failed" ? (
            <button
              type="button"
              onClick={() => {
                setNotice("Trying to turn on call alerts. If this stays, use a normal Chrome or Edge window and allow notifications.");
                void setCallPush(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-amber-600"
            >
              <BellOff className="size-3.5" /> Retry call alerts
            </button>
          ) : null}
          {callPush === "blocked" ? (
            <button type="button" onClick={() => setNotice("Notifications are blocked for this site. Allow them in your browser's site settings, then refresh the page.")} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold">
              <BellOff className="size-3.5" /> Call alerts blocked
            </button>
          ) : null}
          {callPush === "install" ? (
            <button type="button" onClick={() => setNotice("To get call alerts on iPhone or iPad, tap Share, choose Add to Home Screen, and open Global Guidance from there.")} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold">
              <Bell className="size-3.5" /> Set up call alerts
            </button>
          ) : null}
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
      {ongoing && ongoingFacts && !live && !resuming ? (
        <section aria-label="Call in progress" className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-400 bg-emerald-50 px-4 py-3 dark:border-emerald-500/50 dark:bg-emerald-500/10">
          <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
            <span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/40" />
            {ongoing.kind === "audio" ? <Phone className="size-4" /> : <Video className="size-4" />}
          </span>
          <div className="min-w-[12rem] flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              {ongoing.status === "ringing" ? "Calling" : `${ongoingFacts.kindLabel} call in progress`}
            </p>
            <p className="truncate text-sm font-semibold">{ongoingWith || (ongoingChannel ? titleOf(ongoingChannel) : ongoingFacts.person)}</p>
            <p className="text-xs text-[var(--text-secondary)]">
              {ongoingFacts.direction} · Started {ongoingFacts.start} · {ongoingFacts.minutes}
              {ongoingChannel?.kind === "student" && ongoingChannel.desk
                ? ` · ${STUDENT_DESK_LABELS[ongoingChannel.desk]} chat`
                : ongoingChannel && ongoingChannel.kind !== "dm" ? ` · ${titleOf(ongoingChannel)}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void rejoinCall(ongoing)} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">
              <Phone className="size-3.5" /> Rejoin call
            </button>
            <button type="button" onClick={() => void endOngoingCall(ongoing)} className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white">
              <PhoneOff className="size-3.5" /> {ongoing.kind === "meeting" ? "Leave meeting" : "End call"}
            </button>
          </div>
        </section>
      ) : null}
      {answering || starting ? (
        <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm font-semibold">
          <Loader2 className="size-4 animate-spin text-[var(--accent)]" /> {answering ? "Connecting your call..." : "Starting your call..."}
        </p>
      ) : null}
      {incoming ? (
        <IncomingCallCard
          name={callerName}
          kind={incoming.kind}
          soundOn={callSound}
          createdAt={incoming.createdAt}
          when={new Date(incoming.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
          acceptLabel="Accept"
          onAccept={() => void acceptCall()}
          onDecline={() => void declineCall()}
        />
      ) : null}

      {section === "calls" && !(live && stream) ? (
        <div className="h-[calc(100dvh-12rem)] min-h-[28rem] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <CallHistory
            calls={calls}
            liveActions={liveActions}
            roles={roles}
            isStudent={isStudent}
            onNewMeeting={isStudent ? undefined : () => setDialog("meeting")}
            meId={me.id}
            names={names}
            now={now}
            everyone={callScope === "everyone"}
            needsSql={isAdmin && callScope === "missing"}
            onOpen={(channelId) => { setSection("chat"); void openChannel(channelId); }}
            onCallBack={(call) => void callBack(call)}
            isAdmin={isAdmin}
            recordsReady={recordsReady}
            onMore={moreCalls ? () => void loadMoreCalls() : null}
            onChanged={() => {
              olderCalls.current = [];
              setHistoryTick((current) => current + 1);
            }}
          />
        </div>
      ) : null}

      <div className={`${section === "calls" && !(live && stream) ? "hidden" : "grid"} h-[calc(100dvh-8.5rem)] min-h-[36rem] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] ${live && stream ? "" : isStudent ? "xl:grid-cols-[minmax(0,1fr)_18rem]" : meetingChatId && !live ? "md:grid-cols-[17rem_minmax(0,1fr)]" : "md:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_18rem]"}`}>
        {isStudent ? null : (
        <aside className={`${live && stream ? "hidden" : pane === "list" ? "flex" : "hidden"} min-h-0 flex-col border-[var(--border)] ${live && stream ? "" : "md:flex md:border-r"}`}>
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
                {item === "calls" && calls.some(isLiveCall) ? <span aria-label="Call in progress" className="ml-1.5 inline-block size-2 animate-pulse rounded-full bg-emerald-500" /> : null}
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
                {calls.some(isLiveCall) ? (
                  <ChannelGroup title="Live calls">
                    {calls.filter(isLiveCall).map((call) => {
                      const facts = describeCall(call, me.id, names, now);
                      return (
                        <button key={call.id} type="button" onClick={() => (channels.some((channel) => channel.id === call.channelId) ? void openChannel(call.channelId) : setSection("calls"))} className="flex w-full items-center gap-2 rounded-lg bg-emerald-500/10 px-2 py-1.5 text-left">
                          <span className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-500" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{facts.person}</span>
                            <span className="block truncate text-[11px] text-[var(--text-secondary)]">{facts.kindLabel} · {facts.minutes}</span>
                          </span>
                        </button>
                      );
                    })}
                  </ChannelGroup>
                ) : null}
                <ChannelGroup title="Channels" action={isAdmin ? () => setDialog("channel") : undefined}>
                  {channelList.map((channel) => (
                    <ChannelButton key={channel.id} channel={channel} active={!meetingChatId && channel.id === selectedId} names={names} onClick={() => void openChannel(channel.id)} />
                  ))}
                </ChannelGroup>
                <ChannelGroup title="Direct messages" action={() => setDialog("dm")}>
                  {directList.map((channel) => (
                    <ChannelButton key={channel.id} channel={channel} active={!meetingChatId && channel.id === selectedId} names={names} online={channel.peerId ? online(channel.peerId) : false} onClick={() => void openChannel(channel.id)} />
                  ))}
                </ChannelGroup>
                <ChannelGroup title="Groups" action={() => setDialog("group")}>
                  {groupList.map((channel) => (
                    <ChannelButton key={channel.id} channel={channel} active={!meetingChatId && channel.id === selectedId} names={names} onClick={() => void openChannel(channel.id)} />
                  ))}
                  {shownMeetingChats.length ? (
                    <div className="mt-2 space-y-0.5 border-l border-[var(--border)] pl-2">
                      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Meeting chats</p>
                      {shownMeetingChats.map((chat) => (
                        <button key={chat.id} type="button" onClick={() => openMeetingChat(chat.id)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left ${meetingChatId === chat.id ? "bg-[var(--accent)]/15" : "hover:bg-[var(--bg-elevated)]"}`}>
                          <MessageSquare className="size-3.5 shrink-0 text-[var(--accent)]" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">{chat.title}</span>
                            <span className="block truncate text-[10px] text-[var(--text-muted)]">
                              {new Date(chat.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {chat.messages} {chat.messages === 1 ? "message" : "messages"}
                            </span>
                          </span>
                          {chat.status === "active" || chat.status === "ringing" ? <span aria-label="Meeting in progress" className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-500" /> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </ChannelGroup>
                {students.length > 0 || isAdmin || me.role === "staff" || me.role === "hr_manager" ? (
                  <ChannelGroup title="Students">
                    {studentList.map((student) => {
                      const channel = channels.find((item) => item.id === student.channelId);
                      return (
                        <ChannelButton
                          key={student.leadId}
                          channel={channel ?? { id: student.leadId, kind: "student", visibility: "private", slug: null, name: student.name, description: null, unread: 0, peerId: student.userId, memberRole: "member", leadId: student.leadId }}
                          active={!meetingChatId && Boolean((channel && channel.id === selectedId) || (selected?.kind === "student" && selected.leadId === student.leadId))}
                          names={names}
                          online={student.userId ? online(student.userId) : false}
                          onClick={() => void openStudent(student)}
                        />
                      );
                    })}
                    {studentList.length === 0 ? (
                      <p className="px-2 py-1 text-xs text-[var(--text-muted)]">{query.trim() ? "No matching students." : "No students with portal access yet."}</p>
                    ) : null}
                  </ChannelGroup>
                ) : null}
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
        )}

        <main className={`${(isStudent ? pane !== "info" || Boolean(live) : pane === "thread") || section === "calls" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col ${isStudent ? "xl:flex" : "md:flex"}`}>
          {live && stream ? (
            <CallRoom
              callId={live.id}
              kind={live.kind}
              me={me.id}
              placeCall={live.placeCall}
              peerIds={joinedPeers}
              party={(live.participants ?? []).filter((person) => person.userId !== me.id && !(channels.some((channel) => channel.id === live.channelId && channel.kind === "student") && (person.state === "left" || person.state === "declined")))}
              names={names}
              handles={handles}
              people={mentionPeople}
              channelId={live.channelId}
              localStream={stream}
              outgoing={live.placeCall}
              openedAt={live.openedAt}
              startedAt={live.startedAt}
              recordingEnabled={recordsReady}
              onLeave={() => void finishCall(false)}
              onEndForEveryone={live.kind === "meeting" && live.startedBy === me.id ? () => void finishCall(true) : null}
            />
          ) : meetingChatId ? (
            <MeetingChat key={meetingChatId} callId={meetingChatId} meId={me.id} names={names} handles={handles} people={mentionPeople} onClose={() => { setMeetingChatId(null); setPane("list"); }} />
          ) : selected ? (
            <>
              {showDeskTabs ? (
                <div role="tablist" aria-label="Student conversations" className="flex flex-wrap gap-1.5 border-b border-[var(--border)] px-3 py-2">
                  {deskTabs.map((desk) => {
                    const leadId = selected.leadId!;
                    const target = channels.find((channel) => channel.kind === "student" && channel.leadId === leadId && channel.desk === desk);
                    const active = selected.desk === desk;
                    return (
                      <button
                        key={desk}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => { if (!active) void openDesk(leadId, desk); }}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${active ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"}`}
                      >
                        {isStudent ? STUDENT_DESK_LABELS[desk] : `${STUDENT_DESK_LABELS[desk]} chat`}
                        {target && calls.some((call) => call.channelId === target.id && isLiveCall(call)) ? <span aria-label="Call in progress" className="size-2 animate-pulse rounded-full bg-emerald-500" /> : null}
                        {!active && target?.unread && (isStudent || desk === "admin") ? <span className="rounded-full bg-[var(--accent)] px-1.5 text-[10px] font-bold text-white">{target.unread}</span> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <header className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
                {isStudent ? null : <button type="button" className="text-xs font-semibold text-[var(--accent)] md:hidden" onClick={() => setPane("list")}>Back</button>}
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-white">{titleOf(selected).slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-bold">{titleOf(selected)}</h2>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    {selected.kind === "student"
                      ? typing.length
                        ? `${typing.join(", ")} typing…`
                        : isStudent
                          ? selectedContacts.some((id) => online(id))
                            ? "Online"
                            : selected.desk === "hr" || selected.desk === "admin"
                              ? `Chat or call ${deskLabel}`
                              : selected.peerId ? "Your counsellor" : "Your support team"
                          : selected.desk ? `Student conversation · ${deskLabel}` : "Student conversation"
                      : selected.description || (typing.length ? `${typing.join(", ")} typing…` : `${detail.members.length || "-"} members`)}
                  </p>
                </div>
                {(selected.kind === "dm" && selected.peerId) || (selected.kind === "student" && (isStudent ? selectedContacts.length > 0 : Boolean(selected.peerId))) ? (
                  <>
                    <IconButton label="Audio call" onClick={() => void startCall("audio", selected, selected.peerId ? [selected.peerId] : selectedContacts)}><Phone className="size-4" /></IconButton>
                    <IconButton label="Video call" onClick={() => void startCall("video", selected, selected.peerId ? [selected.peerId] : selectedContacts)}><Video className="size-4" /></IconButton>
                  </>
                ) : null}
                {selected.kind === "group" ? (
                  <IconButton label="Start meeting" onClick={() => void startMeeting(selected)}><Video className="size-4" /></IconButton>
                ) : null}
                <IconButton label="Details" onClick={() => setPane("info")}><Users className="size-4" /></IconButton>
              </header>
              <MessageSearch supabase={supabase} onPick={(channelId) => void openChannel(channelId)} hits={searchHits} setHits={setSearchHits} />
              {detail.pins[0] ? (
                <p className="flex items-start gap-2 border-b border-amber-300/40 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
                  <Pin className="mt-0.5 size-3.5 shrink-0" />
                  <span className="line-clamp-2">{detail.pins[0].body}</span>
                </p>
              ) : null}
              <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-elevated)]/45 px-5 py-4">
                {threadLoading ? (
                  <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--text-muted)]"><Loader2 className="size-4 animate-spin" /> Loading messages…</p>
                ) : (
                  <button type="button" className="text-xs font-semibold text-[var(--accent)]" onClick={() => void loadEarlier(selected.id)}>Load earlier</button>
                )}
                {!threadLoading && threadItems.length === 0 ? <p className="py-8 text-center text-sm text-[var(--text-muted)]">No messages yet. Say hello when you are ready.</p> : null}
                {(threadLoading ? [] : threadItems).map((item, index) => {
                  if (item.kind === "call" && item.call) {
                    return <CallEventCard key={item.call.id} call={item.call} meId={me.id} names={names} now={now} onCallBack={(call) => void callBack(call)} liveActions={liveActions} />;
                  }
                  const message = item.message;
                  if (!message) return null;
                  const previous = threadItems[index - 1]?.message;
                  const grouped = sameChatGroup(previous, message);
                  const mine = message.senderId === me.id;
                  const name = names[message.senderId] ?? fallbackName;
                  const likes = message.reactions.filter((reaction) => reaction.emoji === CHAT_LIKE);
                  const pinned = detail.pins.some((pinItem) => pinItem.id === message.id);
                  if (editing === message.id) {
                    return (
                      <div key={message.id}>
                        <ChatBubble
                          mine={mine}
                          name={name}
                          username={chatHandle(name, handles[message.senderId])}
                          createdAt={message.createdAt}
                          body={message.body}
                          attachments={message.attachments}
                          liked={false}
                          likeCount={0}
                          starred={false}
                          pinned={false}
                          showMeta={!grouped}
                        />
                        <ChatEditPanel
                          initial={message.body}
                          onCancel={() => setEditing(null)}
                          onSave={(value) => void saveEdit(message.id, value)}
                        />
                      </div>
                    );
                  }
                  return (
                    <ChatBubble
                      key={message.id}
                      mine={mine}
                      name={name}
                      username={chatHandle(name, handles[message.senderId])}
                      createdAt={message.createdAt}
                      edited={Boolean(message.editedAt && !message.deletedAt)}
                      body={message.deletedAt ? "" : message.body}
                      deleted={Boolean(message.deletedAt)}
                      reply={Boolean(message.replyTo)}
                      attachments={message.deletedAt ? [] : message.attachments}
                      reactions={message.reactions}
                      liked={likes.some((reaction) => reaction.userId === me.id)}
                      likeCount={likes.length}
                      starred={stars.includes(message.id)}
                      pinned={pinned}
                      showMeta={!grouped}
                      onLike={() => void react(message.id, CHAT_LIKE)}
                      onStar={() => void star(message.id)}
                      onPin={() => void pin(message.id, !pinned)}
                      onReact={(emoji) => void react(message.id, emoji)}
                      actions={
                        <>
                          <button type="button" className="font-semibold text-[var(--text-muted)]" onClick={() => setReplyTo(message.id)}>Reply</button>
                          {mine ? <button type="button" className="font-semibold text-[var(--text-muted)]" onClick={() => setEditing(message.id)}>Edit</button> : null}
                        </>
                      }
                    />
                  );
                })}
              </div>
              <div className="border-t border-[var(--border)] bg-[var(--bg-card)] p-3">
                {replyTo ? <p className="mb-2 text-xs text-[var(--text-muted)]">Replying <button type="button" onClick={() => setReplyTo(null)} className="font-semibold text-[var(--accent)]">Cancel</button></p> : null}
                <ChatComposer
                  value={draft}
                  placeholder={`Message ${titleOf(selected)} · type @ to tag`}
                  people={mentionPeople}
                  disabled={busy}
                  pendingFile={pendingFile}
                  onChange={onType}
                  onSend={() => void onSubmit({ preventDefault() {} } as FormEvent)}
                  onAttach={attach}
                  onClearFile={() => setPendingFile(null)}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-[var(--text-muted)]">
              {isStudent ? "Your conversation will be available once your student account is linked." : "Choose a channel or direct message."}
            </div>
          )}
        </main>

        <aside className={`${live || section === "calls" || (meetingChatId && !live) ? "hidden" : pane === "info" ? "flex" : "hidden"} min-h-0 flex-col border-[var(--border)] ${live || section === "calls" || (meetingChatId && !live) ? "" : "xl:flex xl:border-l"}`}>
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-bold">Details</h2>
            <button type="button" className="text-xs font-semibold text-[var(--accent)] xl:hidden" onClick={() => setPane("thread")}>Close</button>
          </div>
          {selected ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Conversation</p>
                <p className="mt-1 font-semibold">{titleOf(selected)}</p>
                <p className="text-xs text-[var(--text-secondary)]">{selected.kind === "student" ? "Private student conversation" : `${selected.visibility} · ${selected.kind}`}</p>
                {selected.description ? <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{selected.description}</p> : null}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">{isStudent ? "Your contact" : "Members"}</p>
                <ul className="mt-2 space-y-2">
                  {detail.members.map((member) => (
                    <li key={member.userId} className="flex items-center gap-2 rounded-xl bg-[var(--bg-elevated)] px-2 py-1.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-sky-500 text-[10px] font-bold text-white">{(names[member.userId] ?? fallbackName).slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0 flex-1 truncate">{names[member.userId] ?? fallbackName} <span className="text-[var(--text-muted)]">@{chatHandle(names[member.userId] ?? fallbackName, handles[member.userId])}</span>{member.role === "admin" ? " · admin" : ""}</span>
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
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Starred</p>
                {messages.filter((message) => stars.includes(message.id)).length === 0 ? <p className="mt-1 text-xs text-[var(--text-muted)]">No starred messages.</p> : null}
                <ul className="mt-2 space-y-2">
                  {messages.filter((message) => stars.includes(message.id)).map((message) => (
                    <li key={message.id} className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1.5 text-xs">{message.body}</li>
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

      {dialog && !isStudent ? (
        <Dialog title={dialogTitle(dialog)} onClose={() => setDialog(null)}>
          {dialog === "dm" ? <PersonPicker people={people.filter((person) => person.id !== me.id)} onPick={(person) => void run(async () => { const result = await supabase.rpc("chat_open_dm", { other: person.id }); if (!result.error && result.data) await openChannel(String(result.data), false); return result; }, `Conversation with ${person.name} is open.`)} /> : null}
          {dialog === "channel" ? <ChannelForm onSubmit={(input) => void run(() => supabase.rpc("chat_create_channel", input), "Channel created.")} /> : null}
          {dialog === "group" || dialog === "meeting" ? (
            <GroupForm
              people={people.filter((person) => person.id !== me.id)}
              meeting={dialog === "meeting"}
              onSubmit={(title, ids, agenda) => void (async () => {
                const created = await supabase.rpc("chat_create_group", { title, members: ids });
                if (created.error || !created.data) {
                  setError(created.error?.message ?? "The group could not be created.");
                  return;
                }
                const channelId = String(created.data);
                await refresh();
                const channel: ConnectChannel = { id: channelId, kind: "group", visibility: "private", slug: null, name: title, description: null, unread: 0, peerId: null, memberRole: "admin" };
                setDialog(null);
                await openChannel(channelId, dialog === "meeting");
                if (dialog === "meeting") await startCall("meeting", channel, ids.slice(0, 3), { title, agenda });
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
    if (channel.kind === "student") {
      await startCall(call.kind === "video" ? "video" : "audio", channel, channel.peerId ? [channel.peerId] : channel.contactIds ?? []);
      return;
    }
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
    if (rpcError) setError(setupMessage(rpcError.message));
    else if (selected) await openChannel(selected.id, false);
  }

  async function star(messageId: string) {
    const starred = stars.includes(messageId);
    const { error: rpcError } = await supabase.rpc("chat_star_message", { message: messageId, should_star: !starred });
    if (rpcError) setError(setupMessage(rpcError.message));
    else setStars((current) => (starred ? current.filter((id) => id !== messageId) : [...current, messageId]));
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
  const Icon = channel.kind === "student" ? GraduationCap : channel.visibility === "announcement" ? Megaphone : channel.visibility === "private" || channel.kind !== "channel" ? Lock : Hash;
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
  if (channel.kind === "student") return channel.name ?? names[channel.peerId ?? ""] ?? "Student";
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

function GroupForm({ people, meeting, onSubmit }: { people: ConnectPerson[]; meeting: boolean; onSubmit: (title: string, ids: string[], agenda: string) => void }) {
  const [title, setTitle] = useState(meeting ? "Meeting" : "");
  const [agenda, setAgenda] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  return (
    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); onSubmit(title, ids, agenda); }}>
      <Field label="Name" value={title} onChange={setTitle} />
      {meeting ? (
        <label className="block text-xs font-semibold">
          Agenda
          <textarea value={agenda} maxLength={2000} rows={2} onChange={(event) => setAgenda(event.target.value)} placeholder="What is this meeting about?" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm font-normal" />
        </label>
      ) : null}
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
