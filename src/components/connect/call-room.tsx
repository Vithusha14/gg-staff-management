"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MessageSquare, Mic, MicOff, MonitorUp, MonitorX, Phone, PhoneOff, Video, VideoOff, Volume2 } from "lucide-react";
import { ChannelCallChat } from "@/components/connect/channel-call-chat";
import type { ChatMentionPerson } from "@/components/connect/chat-composer";
import { MeetingChat, logMeetingEvent } from "@/components/connect/meeting-chat";
import { initials } from "@/components/connect/incoming-call-card";
import { createClient } from "@/lib/supabase/client";
import type { IceServer } from "@/lib/connect/ice";
import { liveTopic } from "@/lib/connect/incoming-calls";
import { CallRecorder } from "@/lib/connect/call-recorder";
import { RING_TIMEOUT_MS } from "@/lib/connect/call-session";
import { callIceConfig, prioritiseAudio, saveCallVolume, savedCallVolume, tuneSpeech } from "@/lib/connect/call-audio";

type VideoMode = "off" | "camera" | "screen";

type SignalPayload = RTCSessionDescriptionInit & RTCIceCandidateInit & {
  sid?: string;
  to?: string;
  gen?: string;
  control?: "hello" | "media";
  video?: VideoMode;
  reply?: boolean;
  canRecord?: boolean;
};

type SignalRow = {
  id?: string;
  sender_id: string;
  recipient_id: string;
  kind: "offer" | "answer" | "ice" | "hangup";
  payload: SignalPayload;
};

type Link = {
  pc: RTCPeerConnection;
  remote: string;
  gen: string;
  video: RTCRtpTransceiver | null;
  described: boolean;
  held: RTCIceCandidateInit[];
  pending: RTCIceCandidateInit[];
  createdAt: number;
  changedAt: number;
};

function token() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function CallRoom({
  callId,
  kind,
  me,
  placeCall,
  peerIds,
  party = [],
  names,
  localStream,
  outgoing = true,
  openedAt,
  startedAt,
  recordingEnabled = false,
  channelId,
  handles = {},
  people = [],
  onLeave,
  onEndForEveryone,
}: {
  callId: string;
  kind: "audio" | "video" | "meeting";
  me: string;
  placeCall: boolean;
  peerIds: string[];
  party?: { userId: string; state: string }[];
  names: Record<string, string>;
  handles?: Record<string, string>;
  people?: ChatMentionPerson[];
  channelId: string;
  localStream: MediaStream;
  outgoing?: boolean;
  openedAt?: string;
  startedAt: string | null;
  recordingEnabled?: boolean;
  onLeave: () => void;
  onEndForEveryone: (() => void) | null;
}) {
  const [remoteVideo, setRemoteVideo] = useState<Record<string, MediaStream>>({});
  const [remoteAudio, setRemoteAudio] = useState<Record<string, MediaStream>>({});
  const [remoteModes, setRemoteModes] = useState<Record<string, VideoMode>>({});
  const [cannotRecord, setCannotRecord] = useState<Record<string, boolean>>({});
  const [states, setStates] = useState<Record<string, string>>({});
  const [muted, setMuted] = useState(() => localStream.getAudioTracks().some((track) => !track.enabled));
  const [cameraOn, setCameraOn] = useState(() => kind === "video" && localStream.getVideoTracks().some((track) => track.enabled));
  const [screen, setScreen] = useState<MediaStream | null>(null);
  const [cameraVersion, setCameraVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [turnConfigured, setTurnConfigured] = useState<boolean | null>(null);
  const [iceReady, setIceReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [volume, setVolume] = useState(savedCallVolume);
  const [weak, setWeak] = useState(false);
  const peerKey = peerIds.join(",");
  const links = useRef(new Map<string, Link>());
  const iceServers = useRef<IceServer[]>([{ urls: "stun:stun.l.google.com:19302" }]);
  const audioNodes = useRef(new Map<string, HTMLAudioElement>());
  const screenRef = useRef<MediaStreamTrack | null>(null);
  const cameraRef = useRef(cameraOn);
  const [ringFrom] = useState(() => {
    const age = openedAt ? Date.now() - new Date(openedAt).getTime() : 0;
    return Date.now() - (age > 0 && age < RING_TIMEOUT_MS.meeting ? age : 0);
  });
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const peersRef = useRef<string[]>(peerIds);
  const controlRef = useRef<{ greet: (peerId: string) => void; announce: () => void } | null>(null);
  const recorderRef = useRef<CallRecorder | null>(null);
  const sharing = screen !== null;

  function localVideoTrack() {
    if (screenRef.current) return screenRef.current;
    return cameraRef.current ? localStream.getVideoTracks()[0] ?? null : null;
  }

  function localMode(): VideoMode {
    if (screenRef.current) return "screen";
    return cameraRef.current && localStream.getVideoTracks().length > 0 ? "camera" : "off";
  }

  const mediaRef = useRef({ localVideoTrack, localMode });
  useEffect(() => {
    mediaRef.current = { localVideoTrack, localMode };
    peersRef.current = peerKey ? peerKey.split(",") : [];
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const sid = token();
    let cancelled = false;
    const seen = new Set<string>();
    const chains = new Map<string, Promise<void>>();
    const outbox = new Map<string, { kind: SignalRow["kind"]; payload: object }[]>();
    const sending = new Map<string, Promise<void>>();
    const remoteSids = new Map<string, string>();
    const greeted = new Set<string>();
    const orphans = new Map<string, RTCIceCandidateInit[]>();
    const connections = links.current;
    let configReady = false;
    const early: SignalRow[] = [];
    let cursor: string | null = null;

    const initiates = (peerId: string) => (kind === "meeting" ? me < peerId : placeCall);

    // Signals queued together go out in one request, in order.
    async function drain(peerId: string) {
      await Promise.resolve();
      while (!cancelled && outbox.get(peerId)?.length) {
        const batch = outbox.get(peerId)!.splice(0);
        const rows = batch.map((item) => ({ call_id: callId, sender_id: me, recipient_id: peerId, kind: item.kind, payload: { ...item.payload, sid } }));
        let { error: insertError } = await supabase.from("chat_signals").insert(rows);
        if (insertError && !cancelled) {
          await new Promise((resolve) => window.setTimeout(resolve, 400));
          if (cancelled) break;
          ({ error: insertError } = await supabase.from("chat_signals").insert(rows));
        }
        if (insertError && !cancelled && batch.some((item) => item.kind !== "ice")) setError(insertError.message);
      }
      sending.delete(peerId);
    }

    function send(peerId: string, signal: SignalRow["kind"], payload: object) {
      const queue = outbox.get(peerId) ?? [];
      queue.push({ kind: signal, payload });
      outbox.set(peerId, queue);
      let running = sending.get(peerId);
      if (!running) {
        running = drain(peerId).catch(() => {
          sending.delete(peerId);
        });
        sending.set(peerId, running);
      }
      return running;
    }

    // Control messages travel as tagged ICE rows, which need no extra signal type.
    function control(peerId: string, payload: Partial<SignalPayload>) {
      return send(peerId, "ice", payload);
    }

    function hello(peerId: string, reply = false) {
      greeted.add(peerId);
      void control(peerId, { control: "hello", reply, video: mediaRef.current.localMode(), canRecord: CallRecorder.supported() });
    }

    function drop(peerId: string) {
      const link = connections.get(peerId);
      if (!link) return;
      connections.delete(peerId);
      link.pc.onicecandidate = null;
      link.pc.ontrack = null;
      link.pc.onconnectionstatechange = null;
      link.pc.close();
      setRemoteVideo((current) => omit(current, peerId));
      setRemoteAudio((current) => omit(current, peerId));
      setStates((current) => ({ ...current, [peerId]: "connecting" }));
    }

    function open(peerId: string, remote: string, gen: string) {
      drop(peerId);
      const pc = new RTCPeerConnection({ iceServers: iceServers.current, bundlePolicy: "max-bundle" });
      const link: Link = { pc, remote, gen, video: null, described: false, held: [], pending: orphans.get(gen) ?? [], createdAt: Date.now(), changedAt: Date.now() };
      orphans.delete(gen);
      connections.set(peerId, link);
      pc.onicecandidate = (event) => {
        if (!event.candidate || cancelled || connections.get(peerId) !== link) return;
        const candidate = event.candidate.toJSON();
        if (link.described) void send(peerId, "ice", { ...candidate, to: remote, gen });
        else link.held.push(candidate);
      };
      pc.ontrack = (event) => {
        if (cancelled || connections.get(peerId) !== link) return;
        const stream = new MediaStream([event.track]);
        if (event.track.kind === "audio") {
          setRemoteAudio((current) => ({ ...current, [peerId]: stream }));
          recorderRef.current?.addTrack(event.track);
        } else {
          setRemoteVideo((current) => ({ ...current, [peerId]: stream }));
        }
      };
      pc.onconnectionstatechange = () => {
        if (cancelled || connections.get(peerId) !== link) return;
        link.changedAt = Date.now();
        setStates((current) => ({ ...current, [peerId]: pc.connectionState }));
        if (pc.connectionState === "connected") {
          setError(null);
          void prioritiseAudio(pc);
          void control(peerId, { control: "media", to: remote, video: mediaRef.current.localMode() });
        }
      };
      return link;
    }

    async function describe(peerId: string, link: Link, signal: "offer" | "answer") {
      const description = link.pc.localDescription;
      if (!description) return;
      const sent = send(peerId, signal, { type: description.type, sdp: description.sdp, to: link.remote, gen: link.gen });
      link.described = true;
      for (const candidate of link.held.splice(0)) void send(peerId, "ice", { ...candidate, to: link.remote, gen: link.gen });
      await sent;
    }

    async function connect(peerId: string, remote: string) {
      const link = open(peerId, remote, token());
      const audio = localStream.getAudioTracks()[0];
      if (audio) link.pc.addTransceiver(audio, { direction: "sendrecv", streams: [localStream] });
      // A video lane is always opened so screen sharing works without renegotiating.
      link.video = link.pc.addTransceiver("video", { direction: "sendrecv", streams: [localStream] });
      await link.video.sender.replaceTrack(mediaRef.current.localVideoTrack());
      await setTuned(link.pc, await link.pc.createOffer());
      await describe(peerId, link, "offer");
    }

    async function flush(link: Link) {
      for (const candidate of link.pending.splice(0)) {
        try {
          await link.pc.addIceCandidate(candidate);
        } catch {
          // A late candidate after the peer closes is safe to ignore.
        }
      }
    }

    async function applySignal(row: SignalRow) {
      if (cancelled || !row || row.sender_id === me || (row.recipient_id && row.recipient_id !== me)) return;
      if (row.id) {
        if (seen.has(row.id)) return;
        seen.add(row.id);
      }
      const peerId = row.sender_id;
      const payload = row.payload ?? ({} as SignalPayload);
      if (!payload.sid) return;
      const link = connections.get(peerId);

      if (payload.control === "hello") {
        const known = remoteSids.get(peerId);
        remoteSids.set(peerId, payload.sid);
        if (payload.video) setRemoteModes((current) => ({ ...current, [peerId]: payload.video! }));
        if (typeof payload.canRecord === "boolean") setCannotRecord((current) => ({ ...current, [peerId]: !payload.canRecord }));
        if (initiates(peerId)) {
          const state = link?.pc.connectionState;
          const lost = link && !payload.reply && ((state === "disconnected" && Date.now() - link.changedAt > 5000) || (state === "connecting" && Date.now() - link.createdAt > 12000));
          if (!link || link.remote !== payload.sid || state === "failed" || lost) await connect(peerId, payload.sid);
        } else {
          if (link && link.remote !== payload.sid) drop(peerId);
          if (!payload.reply || known !== payload.sid) hello(peerId, true);
        }
        return;
      }
      if (payload.to !== sid) return;
      if (payload.control === "media") {
        if (payload.video) setRemoteModes((current) => ({ ...current, [peerId]: payload.video! }));
        return;
      }

      if (row.kind === "offer") {
        if (!payload.gen || link?.gen === payload.gen) return;
        remoteSids.set(peerId, payload.sid);
        const next = open(peerId, payload.sid, payload.gen);
        await next.pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
        for (const transceiver of next.pc.getTransceivers()) {
          transceiver.direction = "sendrecv";
          transceiver.sender.setStreams?.(localStream);
          if (transceiver.receiver.track.kind === "audio") {
            await transceiver.sender.replaceTrack(localStream.getAudioTracks()[0] ?? null);
          } else {
            next.video = transceiver;
            await transceiver.sender.replaceTrack(mediaRef.current.localVideoTrack());
          }
        }
        await setTuned(next.pc, await next.pc.createAnswer());
        await describe(peerId, next, "answer");
        await flush(next);
        return;
      }

      if (!link || link.gen !== payload.gen) {
        if (row.kind === "ice" && payload.gen && payload.candidate) {
          orphans.set(payload.gen, [...(orphans.get(payload.gen) ?? []), candidateOf(payload)]);
        }
        return;
      }
      if (row.kind === "answer") {
        if (link.pc.signalingState === "have-local-offer") {
          await link.pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
        }
        if (link.pc.remoteDescription) await flush(link);
      } else if (row.kind === "ice") {
        link.pending.push(candidateOf(payload));
        if (link.pc.remoteDescription) await flush(link);
      }
    }

    function queueSignal(row: SignalRow) {
      if (cancelled || !row?.sender_id || row.sender_id === me || row.recipient_id !== me) return;
      if (row.id && seen.has(row.id)) return;
      if (!configReady) {
        early.push(row);
        return;
      }
      const peerId = row.sender_id;
      const previous = chains.get(peerId) ?? Promise.resolve();
      const next = previous.then(() => applySignal(row)).catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "The call connection failed.");
      });
      chains.set(peerId, next);
    }

    let loading = false;
    async function loadSignals() {
      if (loading) return;
      loading = true;
      try {
        let request = supabase
          .from("chat_signals")
          .select("id, sender_id, recipient_id, kind, payload, created_at")
          .eq("call_id", callId)
          .eq("recipient_id", me)
          .order("created_at", { ascending: true });
        // Overlap slightly so a signal saved a moment late is not missed.
        if (cursor) request = request.gte("created_at", new Date(Math.max(floor, Date.parse(cursor) - 2000)).toISOString());
        const { data } = await request;
        const rows = ((data ?? []) as (SignalRow & { created_at: string })[])
          .sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at) || SIGNAL_ORDER[x.kind] - SIGNAL_ORDER[y.kind]);
        for (const row of rows) {
          if (!cursor || Date.parse(row.created_at) >= Date.parse(cursor)) cursor = row.created_at;
          queueSignal(row);
        }
      } finally {
        loading = false;
      }
    }

    const channel = supabase
      .channel(liveTopic(`gg-call-${callId}`))
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_signals", filter: `call_id=eq.${callId}` },
        (payload) => {
          queueSignal(payload.new as SignalRow);
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && configReady) void loadSignals();
      });

    let floor = 0;
    let replay = 0;
    let tick = 0;
    void (async () => {
      const [config, { data: recent }] = await Promise.all([
        callIceConfig(),
        supabase
          .from("chat_signals")
          .select("id, sender_id, recipient_id, kind, payload, created_at")
          .eq("call_id", callId)
          .eq("recipient_id", me)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (cancelled) return;
      iceServers.current = config.iceServers;
      setTurnConfigured(config.turnConfigured);
      // Signals from before this page opened belong to an earlier session.
      const before = (recent ?? []) as (SignalRow & { created_at: string })[];
      if (before[0]) {
        cursor = String(before[0].created_at);
        floor = Date.parse(cursor);
      }
      const latestHello = new Map<string, SignalRow>();
      for (const row of before) {
        if (row.payload?.control === "hello" && !latestHello.has(row.sender_id) && Date.now() - Date.parse(row.created_at) < 15_000) {
          latestHello.set(row.sender_id, row);
        }
        seen.add(String(row.id));
      }
      configReady = true;
      // A peer that greeted just before this page was ready is answered straight away.
      for (const row of latestHello.values()) {
        seen.delete(String(row.id));
        queueSignal(row);
      }
      for (const row of early.splice(0)) queueSignal(row);
      controlRef.current = {
        greet: (peerId) => {
          if (peerId !== me && !greeted.has(peerId)) hello(peerId);
        },
        announce: () => {
          for (const [peerId, link] of connections) {
            void control(peerId, { control: "media", to: link.remote, video: mediaRef.current.localMode() });
          }
        },
      };
      setIceReady(true);
      replay = window.setInterval(() => {
        if (cancelled) return;
        tick += 1;
        const peers = peersRef.current.filter((peerId) => peerId !== me);
        const unsettled = peers.filter((peerId) => connections.get(peerId)?.pc.connectionState !== "connected");
        if (unsettled.length > 0 || tick % 4 === 0) void loadSignals();
        if (tick % 2 !== 0) return;
        for (const peerId of unsettled) {
          const link = connections.get(peerId);
          const state = link?.pc.connectionState;
          const age = link ? Date.now() - link.createdAt : 0;
          const stuck = !link || state === "failed" || state === "closed"
            || (state === "new" && age > 6000)
            || (state === "connecting" && age > 15000)
            || (state === "disconnected" && Date.now() - link.changedAt > 8000);
          if (!stuck) continue;
          if (initiates(peerId) && link) {
            hello(peerId);
            const remote = remoteSids.get(peerId) ?? link.remote;
            const previous = chains.get(peerId) ?? Promise.resolve();
            chains.set(peerId, previous.then(() => (connections.get(peerId) === link ? connect(peerId, remote) : undefined)).catch(() => undefined));
          } else if (!link || tick % 4 === 0) {
            hello(peerId);
          }
        }
      }, 1500);
    })();

    return () => {
      cancelled = true;
      controlRef.current = null;
      window.clearInterval(replay);
      void supabase.removeChannel(channel);
      connections.forEach((link) => link.pc.close());
      connections.clear();
      setIceReady(false);
    };
  }, [callId, me, kind, placeCall, localStream]);

  useEffect(() => {
    if (!iceReady) return;
    for (const peerId of peerKey ? peerKey.split(",") : []) controlRef.current?.greet(peerId);
  }, [peerKey, iceReady]);

  useEffect(() => {
    const last = new Map<string, { lost: number; received: number }>();
    const timer = window.setInterval(() => {
      for (const [peerId, { pc }] of links.current) {
        if (pc.connectionState !== "connected") continue;
        void pc.getStats().then((stats) => {
          stats.forEach((report: { type: string; kind?: string; bytesReceived?: number; packetsLost?: number; packetsReceived?: number; jitter?: number }) => {
            if (report.type !== "inbound-rtp" || report.kind !== "audio" || (report.bytesReceived ?? 0) <= 0) return;
            setHearing(true);
            const lost = report.packetsLost ?? 0;
            const received = report.packetsReceived ?? 0;
            const before = last.get(peerId);
            last.set(peerId, { lost, received });
            if (!before || received < before.received) return;
            const dropped = Math.max(0, lost - before.lost);
            const total = dropped + (received - before.received);
            setWeak((total > 20 && dropped / total > 0.08) || (report.jitter ?? 0) > 0.08);
          });
        }).catch(() => undefined);
      }
    }, hearing ? 4000 : 1000);
    return () => window.clearInterval(timer);
  }, [hearing]);

  const inProgress = Boolean(startedAt) && peerIds.length > 0;
  const [linked, setLinked] = useState(false);
  if (!linked && Object.values(states).includes("connected")) setLinked(true);
  // If the usual recorder's browser cannot record, the next participant does.
  const recordsCall = recordingEnabled && inProgress && linked && (kind === "meeting"
    ? peerIds.every((peerId) => me < peerId || cannotRecord[peerId])
    : placeCall || peerIds.every((peerId) => cannotRecord[peerId]));

  useEffect(() => {
    if (!recordsCall || !CallRecorder.supported()) return;
    let recorder: CallRecorder;
    try {
      recorder = new CallRecorder(callId, me, setError);
    } catch {
      return;
    }
    recorderRef.current = recorder;
    localStream.getAudioTracks().forEach((track) => recorder.addTrack(track));
    for (const { pc } of links.current.values()) {
      pc.getReceivers().forEach((receiver) => recorder.addTrack(receiver.track));
    }
    const resume = () => recorder.resume();
    window.addEventListener("pointerdown", resume);
    return () => {
      window.removeEventListener("pointerdown", resume);
      recorderRef.current = null;
      void recorder.stop();
    };
  }, [recordsCall, callId, me, localStream]);

  const logEvent = (event: Parameters<typeof logMeetingEvent>[1]) => {
    if (kind === "meeting") logMeetingEvent(callId, event);
  };

  useEffect(() => () => {
    screenRef.current?.stop();
    screenRef.current = null;
  }, []);

  async function syncVideo() {
    const track = localVideoTrack();
    await Promise.all([...links.current.values()].map(async (link) => {
      if (link.video && link.pc.signalingState !== "closed") await link.video.sender.replaceTrack(track);
    }));
    controlRef.current?.announce();
  }

  async function toggleMute() {
    const next = !muted;
    localStream.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setMuted(next);
    logEvent(next ? "muted" : "unmuted");
  }

  async function startCamera(constraints: MediaTrackConstraints | boolean) {
    const previous = localStream.getVideoTracks()[0];
    if (previous) {
      localStream.removeTrack(previous);
      previous.stop();
    }
    const camera = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
    const track = camera.getVideoTracks()[0];
    if (!track) return;
    localStream.addTrack(track);
    cameraRef.current = true;
    setCameraOn(true);
    setCameraVersion((value) => value + 1);
    await syncVideo();
  }

  async function toggleCamera() {
    if (cameraOn) {
      localStream.getVideoTracks().forEach((track) => {
        localStream.removeTrack(track);
        track.stop();
      });
      cameraRef.current = false;
      setCameraOn(false);
      logEvent("camera_off");
      await syncVideo();
      return;
    }
    try {
      await startCamera(true);
      logEvent("camera_on");
    } catch (cause) {
      setError(permissionMessage(cause, "camera"));
    }
  }

  async function stopSharing() {
    const track = screenRef.current;
    if (!track) return;
    screenRef.current = null;
    track.onended = null;
    track.stop();
    setScreen(null);
    logEvent("screen_off");
    await syncVideo();
  }

  async function shareScreen() {
    if (screenRef.current) {
      await stopSharing();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError("Screen sharing is not supported in this browser. Use a desktop browser to share your screen.");
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      track.contentHint = "detail";
      screenRef.current = track;
      track.onended = () => void stopSharing();
      setScreen(display);
      logEvent("screen_on");
      setError(null);
      await syncVideo();
    } catch (cause) {
      if (cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "AbortError")) return;
      setError(permissionMessage(cause, "screen"));
    }
  }

  async function switchCamera() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((device) => device.kind === "videoinput");
      if (cameras.length < 2) {
        setError("Only one camera is available.");
        return;
      }
      const current = localStream.getVideoTracks()[0]?.getSettings().deviceId;
      const index = Math.max(0, cameras.findIndex((device) => device.deviceId === current));
      const next = cameras[(index + 1) % cameras.length];
      await startCamera({ deviceId: { exact: next.deviceId } });
    } catch (cause) {
      setError(permissionMessage(cause, "camera"));
    }
  }

  const clockStart = startedAt ?? openedAt;
  // Call time begins when the call is answered.
  const elapsedMs = startedAt ? now - new Date(startedAt).getTime() : 0;
  const elapsed = startedAt ? formatDuration(elapsedMs) : "Calling";
  const minuteLabel = startedAt ? formatMinutes(elapsedMs) : "-";
  const connection = peerIds.map((peerId) => states[peerId]).filter(Boolean);
  const connectionLabel = connection.includes("connected")
    ? "Connected"
    : connection.includes("failed")
      ? "Reconnecting"
      : peerIds.length > 0
        ? "Connecting"
        : "Waiting";
  const others = party.length > 0 ? party : peerIds.map((userId) => ({ userId, state: "joined" }));
  const otherNames = others.map((person) => names[person.userId] ?? "Employee");
  const withLabel = otherNames.length === 0 ? "Waiting for someone to join" : otherNames.length <= 2 ? otherNames.join(" and ") : `${otherNames.slice(0, 2).join(", ")} +${otherNames.length - 2}`;
  const kindLabel = kind === "meeting" ? "Group meeting" : kind === "video" ? "Video call" : "Audio call";
  const waiting = others.filter((person) => person.state !== "joined");
  const stillRinging = peerIds.length === 0 && waiting.length > 0;
  const presenter = peerIds.find((peerId) => remoteModes[peerId] === "screen" && remoteVideo[peerId]);

  async function playRemoteAudio() {
    const nodes = [...audioNodes.current.values()];
    const results = await Promise.all(nodes.map((node) => node.play().then(() => true).catch(() => false)));
    if (results.length > 0 && results.every(Boolean)) setSoundBlocked(false);
  }

  return (
    <section className="relative flex h-full min-h-[24rem] flex-col bg-[var(--bg-card)] text-[var(--text-primary)]">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
            {outgoing ? "Outgoing" : "Incoming"} {kindLabel.toLowerCase()}
            {recordingEnabled && inProgress ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] tracking-wide text-rose-600 dark:text-rose-200">
                <span className="size-1.5 animate-pulse rounded-full bg-rose-500" /> Recording
              </span>
            ) : null}
          </p>
          <p className="truncate text-base font-semibold">{otherNames.length > 0 ? `With ${withLabel}` : "Waiting for someone to join"}</p>
          <p className="text-xs text-[var(--text-secondary)]">{stillRinging ? "Ringing" : connectionLabel}</p>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            {outgoing ? "Outgoing" : "Incoming"}
            {clockStart ? ` · ${formatCallDate(clockStart)}` : ""}
            {startedAt ? ` · ${formatClock(startedAt)}` : ""}
            {startedAt ? ` · ${minuteLabel}` : ""}
          </p>
        </div>
        <p className="shrink-0 rounded-2xl bg-[var(--bg-elevated)] px-3 py-2 text-right text-xs text-[var(--text-muted)]">
          <span className="block text-xl font-semibold tabular-nums text-[var(--text-primary)]">{elapsed}</span>
          {startedAt ? minuteLabel : "Connecting"}
        </p>
      </header>
      {turnConfigured === false && connection.includes("failed") ? (
        <p className="bg-amber-500/15 px-4 py-2 text-xs leading-5 text-amber-800 dark:text-amber-100">
          This network is blocking the call. Try another network, such as mobile data or a different Wi-Fi.
        </p>
      ) : null}
      {error ? <p className="bg-rose-500/15 px-4 py-2 text-xs text-rose-700 dark:text-rose-100">{error}</p> : null}
      {soundBlocked ? (
        <button type="button" onClick={() => void playRemoteAudio()} className="bg-sky-500 px-4 py-2 text-left text-sm font-semibold text-white">
          Tap here to hear the call. The browser blocked the sound.
        </button>
      ) : hearing && connection.includes("connected") ? (
        weak ? (
          <p className="bg-amber-500/15 px-4 py-2 text-xs text-amber-800 dark:text-amber-100">The internet connection is weak, so the audio may break up.</p>
        ) : (
          <p className="bg-emerald-500/15 px-4 py-2 text-xs text-emerald-800 dark:text-emerald-100">Call audio is on. You should hear the other person now.</p>
        )
      ) : connection.includes("failed") ? (
        <p className="bg-rose-500/15 px-4 py-2 text-xs text-rose-700 dark:text-rose-100">The connection dropped. Trying to reconnect…</p>
      ) : peerIds.length > 0 ? (
        <p className="px-4 py-2 text-xs text-[var(--text-muted)]">Connecting call audio…</p>
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className={`grid min-h-0 min-w-0 flex-1 content-center gap-4 overflow-y-auto p-5 sm:grid-cols-2 ${chatOpen ? "lg:w-[56%]" : ""}`}>
        {stillRinging ? (
          <div className="col-span-full flex min-h-56 flex-col items-center justify-center gap-4 rounded-3xl bg-[var(--bg-elevated)] p-4">
            <span className="relative flex size-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-sky-400/30" />
              <span className="relative flex size-20 items-center justify-center rounded-full bg-sky-500 text-2xl font-bold text-white">{initials(otherNames[0] ?? "Employee")}</span>
            </span>
            <div className="text-center">
              <p className="text-xl font-semibold">{withLabel}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[var(--accent)]">
                {kind === "video" ? <Video className="size-4" /> : <Phone className="size-4" />}
                Calling · waiting for them to accept
              </p>
              {!startedAt && openedAt ? (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Rings for {Math.max(0, Math.ceil((RING_TIMEOUT_MS[kind === "meeting" ? "meeting" : "call"] - (now - ringFrom)) / 1000))} more seconds
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
        {presenter ? (
          <VideoTile label={`${names[presenter] ?? "Employee"}'s screen`} stream={remoteVideo[presenter]} contain wide />
        ) : null}
        {kind === "audio" && !sharing && !cameraOn ? (
          <AudioCard name={names[me] ?? "You"} title="You" status="On this call" />
        ) : (
          <VideoTile
            label={sharing ? "You are sharing your screen" : "You"}
            stream={screen ?? (cameraOn ? localStream : null)}
            version={cameraVersion}
            contain={sharing}
            emptyLabel={kind === "audio" ? "Audio" : "Camera off"}
          />
        )}
        {peerIds.filter((peerId) => peerId !== presenter).map((peerId) => {
          const mode = remoteModes[peerId] ?? "off";
          const label = names[peerId] ?? "Employee";
          if (kind === "audio" && mode === "off") {
            return <AudioCard key={peerId} name={label} title={label} status={states[peerId] ?? "Connected"} />;
          }
          return (
            <VideoTile
              key={peerId}
              label={`${label}${states[peerId] ? ` · ${states[peerId]}` : ""}`}
              stream={mode !== "off" ? remoteVideo[peerId] ?? null : null}
              contain={mode === "screen"}
              emptyLabel={label}
            />
          );
        })}
        {peerIds.length === 0 && !stillRinging ? <p className="text-sm text-[var(--text-muted)]">Waiting for the other person to accept.</p> : null}
      </div>
      <aside className={`${chatOpen ? "flex" : "hidden"} absolute inset-0 z-10 min-h-0 flex-col border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)] lg:static lg:w-[44%] lg:shrink-0 lg:border-l`}>
        {kind === "meeting" ? (
          <MeetingChat callId={callId} meId={me} names={names} handles={handles} people={people} open={chatOpen} onUnread={setChatUnread} onClose={() => setChatOpen(false)} compact />
        ) : (
          <ChannelCallChat channelId={channelId} meId={me} names={names} handles={handles} people={people} open={chatOpen} onUnread={setChatUnread} onClose={() => setChatOpen(false)} />
        )}
      </aside>
      </div>
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-[var(--border)] bg-[var(--bg-card)] px-4 py-3">
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1.5">
        <CallButton label={muted ? "Unmute" : "Mute"} onClick={() => void toggleMute()}>
          {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
        </CallButton>
        <label title="Call volume" className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-card)] px-3 py-2 text-sm font-semibold">
          <Volume2 className="size-4" aria-hidden />
          <input
            type="range"
            aria-label="Call volume"
            min={0.1}
            max={1}
            step={0.05}
            value={volume}
            onChange={(event) => {
              const next = Number(event.target.value);
              setVolume(next);
              saveCallVolume(next);
            }}
            className="w-20 accent-sky-400"
          />
        </label>
        {kind !== "audio" ? (
          <CallButton label={cameraOn ? "Camera off" : "Camera on"} onClick={() => void toggleCamera()}>
            {cameraOn ? <Video className="size-4" /> : <VideoOff className="size-4" />}
          </CallButton>
        ) : null}
        <CallButton label={sharing ? "Stop sharing" : "Share screen"} onClick={() => void shareScreen()}>
          {sharing ? <MonitorX className="size-4" /> : <MonitorUp className="size-4" />}
        </CallButton>
        {kind !== "audio" ? (
          <CallButton label="Switch camera" onClick={() => void switchCamera()}>
            <Video className="size-4" />
          </CallButton>
        ) : null}
        <CallButton label={chatUnread && !chatOpen ? `Chat · ${chatUnread}` : "Chat"} onClick={() => setChatOpen((value) => !value)}>
          <MessageSquare className="size-4" />
        </CallButton>
        <button type="button" onClick={onLeave} className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white">
          <PhoneOff className="size-4" /> {kind === "meeting" ? "Leave" : "End"}
        </button>
        {onEndForEveryone ? (
          <button type="button" onClick={onEndForEveryone} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-semibold">
            End for everyone
          </button>
        ) : null}
        </div>
      </footer>
      <div className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" aria-hidden="true">
        {Object.entries(remoteAudio).map(([peerId, stream]) => (
          <RemoteAudio
            key={peerId}
            stream={stream}
            volume={volume}
            onNode={(node) => {
              if (node) audioNodes.current.set(peerId, node);
              else audioNodes.current.delete(peerId);
            }}
            onBlocked={() => setSoundBlocked(true)}
            onPlaying={() => setSoundBlocked(false)}
          />
        ))}
      </div>
    </section>
  );
}

async function setTuned(pc: RTCPeerConnection, description: RTCSessionDescriptionInit) {
  try {
    await pc.setLocalDescription({ type: description.type, sdp: tuneSpeech(description.sdp ?? "") });
  } catch {
    await pc.setLocalDescription(description);
  }
}

const SIGNAL_ORDER: Record<SignalRow["kind"], number> = { offer: 0, answer: 1, ice: 2, hangup: 3 };

function candidateOf(payload: SignalPayload): RTCIceCandidateInit {
  return {
    candidate: payload.candidate,
    sdpMid: payload.sdpMid,
    sdpMLineIndex: payload.sdpMLineIndex,
    usernameFragment: payload.usernameFragment,
  };
}

function omit<T>(record: Record<string, T>, key: string) {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

function AudioCard({ name, title, status }: { name: string; title: string; status: string }) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-[1.75rem] border border-[var(--border)] bg-[var(--bg-elevated)] px-5 py-8">
      <span className="flex size-24 items-center justify-center rounded-full bg-sky-500 text-3xl font-bold text-white shadow-lg shadow-sky-500/25">{initials(name)}</span>
      <div className="max-w-full text-center">
        <p className="truncate text-base font-semibold">{title}</p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">{status}</p>
      </div>
    </div>
  );
}

function VideoTile({ label, stream, version = 0, contain = false, wide = false, emptyLabel = "Camera off" }: {
  label: string;
  stream: MediaStream | null;
  version?: number;
  contain?: boolean;
  wide?: boolean;
  emptyLabel?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.srcObject = stream;
    if (stream) void node.play().catch(() => undefined);
  }, [stream, version]);
  return (
    <div className={`relative min-h-40 overflow-hidden rounded-2xl bg-slate-900 text-white ${wide ? "col-span-full" : ""}`}>
      {stream ? (
        <video ref={ref} autoPlay playsInline muted className={`h-full w-full ${contain ? "object-contain" : "object-cover"} ${wide ? "max-h-[60vh]" : "max-h-80"}`} />
      ) : (
        <div className="flex h-full min-h-40 items-center justify-center text-sm text-white/70">{emptyLabel}</div>
      )}
      <span className="absolute bottom-2 left-2 rounded-full bg-black/50 px-2 py-0.5 text-xs">{label}</span>
    </div>
  );
}

function RemoteAudio({
  stream,
  volume,
  onNode,
  onBlocked,
  onPlaying,
}: {
  stream: MediaStream;
  volume: number;
  onNode: (node: HTMLAudioElement | null) => void;
  onBlocked: () => void;
  onPlaying: () => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    const node = ref.current;
    onNode(node);
    if (!node) return;
    node.srcObject = stream;
    node.muted = false;
    node.volume = volume;
    const play = () => {
      if (!node.paused) return;
      void node.play().then(onPlaying).catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "NotAllowedError") onBlocked();
      });
    };
    play();
    const tracks = stream.getAudioTracks();
    tracks.forEach((track) => track.addEventListener("unmute", play));
    window.addEventListener("pointerdown", play);
    return () => {
      tracks.forEach((track) => track.removeEventListener("unmute", play));
      window.removeEventListener("pointerdown", play);
      onNode(null);
    };
    // Playback is retried from the call screen if the browser blocks the first attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline />;
}

function CallButton({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-card)] px-3 py-2 text-sm font-semibold hover:bg-[var(--bg-app)]">
      {children}
      {label}
    </button>
  );
}

function formatClock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatCallDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function formatMinutes(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 1) return `${seconds} sec`;
  return `${minutes} min ${seconds} sec`;
}

function formatDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function permissionMessage(cause: unknown, device: "camera" | "screen") {
  if (cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "PermissionDeniedError")) {
    return device === "screen"
      ? "Screen sharing was blocked. Allow it in the browser when you choose to share."
      : "Camera permission was blocked. Allow the camera in the browser to turn video on.";
  }
  return cause instanceof Error ? cause.message : "The media device could not be started.";
}
