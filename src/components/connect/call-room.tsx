"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Mic, MicOff, MonitorUp, Phone, PhoneOff, Video, VideoOff } from "lucide-react";
import { initials } from "@/components/connect/incoming-call-card";
import { createClient } from "@/lib/supabase/client";
import type { IceServer } from "@/lib/connect/ice";

type SignalRow = {
  sender_id: string;
  recipient_id: string;
  kind: "offer" | "answer" | "ice" | "hangup";
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
};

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
  localStream: MediaStream;
  outgoing?: boolean;
  openedAt?: string;
  startedAt: string | null;
  onLeave: () => void;
  onEndForEveryone: (() => void) | null;
}) {
  const [remotes, setRemotes] = useState<Record<string, MediaStream>>({});
  const [states, setStates] = useState<Record<string, string>>({});
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(kind === "video");
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnConfigured, setTurnConfigured] = useState<boolean | null>(null);
  const [iceReady, setIceReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [hearing, setHearing] = useState(false);
  const peerKey = peerIds.join(",");
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const pcs = useRef(new Map<string, RTCPeerConnection>());
  const iceServers = useRef<IceServer[]>([{ urls: "stun:stun.l.google.com:19302" }]);
  const streamRef = useRef(localStream);
  const offered = useRef(new Set<string>());
  const remoteStreams = useRef(new Map<string, MediaStream>());
  const audioNodes = useRef(new Map<string, HTMLAudioElement>());

  useEffect(() => {
    streamRef.current = localStream;
  }, [localStream]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
  }, [localStream, cameraOn, sharing]);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    const pending = new Map<string, RTCIceCandidateInit[]>();

    function rememberState(peerId: string, pc: RTCPeerConnection) {
      setStates((current) => ({ ...current, [peerId]: pc.connectionState }));
    }

    function attachRemote(peerId: string, track: MediaStreamTrack, stream?: MediaStream) {
      const remote = stream ?? remoteStreams.current.get(peerId) ?? new MediaStream();
      if (!remote.getTracks().some((item) => item.id === track.id)) remote.addTrack(track);
      track.enabled = true;
      remoteStreams.current.set(peerId, remote);
      setRemotes((current) => ({ ...current, [peerId]: remote }));
      if (track.kind === "audio") setHearing(true);
    }

    function ensurePc(peerId: string) {
      const existing = pcs.current.get(peerId);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: iceServers.current });
      pcs.current.set(peerId, pc);
      streamRef.current.getTracks().forEach((track) => pc.addTrack(track, streamRef.current));
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        void supabase.from("chat_signals").insert({
          call_id: callId,
          sender_id: me,
          recipient_id: peerId,
          kind: "ice",
          payload: event.candidate.toJSON(),
        });
      };
      pc.ontrack = (event) => {
        attachRemote(peerId, event.track, event.streams[0]);
      };
      pc.onconnectionstatechange = () => rememberState(peerId, pc);
      return pc;
    }

    async function flush(peerId: string, pc: RTCPeerConnection) {
      const queued = pending.get(peerId) ?? [];
      pending.set(peerId, []);
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(candidate);
        } catch {
          // A late candidate after the peer closes is safe to ignore.
        }
      }
    }

    async function offerTo(peerId: string) {
      if (offered.current.has(peerId) || peerId === me) return;
      offered.current.add(peerId);
      const pc = ensurePc(peerId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const { error: insertError } = await supabase.from("chat_signals").insert({
        call_id: callId,
        sender_id: me,
        recipient_id: peerId,
        kind: "offer",
        payload: pc.localDescription,
      });
      if (insertError) setError(insertError.message);
    }

    const shouldOffer = (peerId: string) => (kind === "meeting" ? me < peerId : placeCall);
    const seen = new Set<string>();
    const chains = new Map<string, Promise<void>>();

    async function applySignal(row: SignalRow & { id?: string }) {
      if (!row || row.sender_id === me || (row.recipient_id && row.recipient_id !== me)) return;
      if (row.id) {
        if (seen.has(row.id)) return;
        seen.add(row.id);
      }
      const pc = ensurePc(row.sender_id);
      if (row.kind === "offer") {
        if (pc.signalingState !== "stable" && pc.signalingState !== "have-remote-offer") return;
        await pc.setRemoteDescription(row.payload as RTCSessionDescriptionInit);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await supabase.from("chat_signals").insert({
          call_id: callId,
          sender_id: me,
          recipient_id: row.sender_id,
          kind: "answer",
          payload: pc.localDescription,
        });
        await flush(row.sender_id, pc);
      } else if (row.kind === "answer") {
        if (!pc.currentRemoteDescription) {
          await pc.setRemoteDescription(row.payload as RTCSessionDescriptionInit);
        }
        await flush(row.sender_id, pc);
      } else if (row.kind === "ice") {
        const candidate = row.payload as RTCIceCandidateInit;
        if (pc.remoteDescription) await pc.addIceCandidate(candidate);
        else pending.set(row.sender_id, [...(pending.get(row.sender_id) ?? []), candidate]);
      }
    }

    function queueSignal(row: SignalRow & { id?: string }) {
      const peerId = row.sender_id;
      const previous = chains.get(peerId) ?? Promise.resolve();
      const next = previous.then(() => applySignal(row)).catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "The call connection failed.");
      });
      chains.set(peerId, next);
    }

    let replay = 0;
    const channel = supabase
      .channel(`gg-call-${callId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_signals", filter: `call_id=eq.${callId}` },
        (payload) => {
          queueSignal(payload.new as SignalRow & { id?: string });
        },
      )
      .subscribe();

    void (async () => {
      try {
        const response = await fetch("/api/connect/ice");
        const body = (await response.json()) as { iceServers?: IceServer[]; turnConfigured?: boolean; error?: string };
        if (!response.ok) throw new Error(body.error || "Call setup could not be loaded.");
        if (cancelled) return;
        iceServers.current = body.iceServers ?? iceServers.current;
        setTurnConfigured(Boolean(body.turnConfigured));
        const { data: waiting } = await supabase
          .from("chat_signals")
          .select("id, sender_id, recipient_id, kind, payload")
          .eq("call_id", callId)
          .order("created_at", { ascending: true });
        if (cancelled) return;
        for (const row of waiting ?? []) queueSignal(row as SignalRow & { id?: string });
        setIceReady(true);
        for (const peerId of peerIds) {
          if (shouldOffer(peerId)) await offerTo(peerId);
        }
        replay = window.setInterval(() => {
          if (cancelled) return;
          void supabase
            .from("chat_signals")
            .select("id, sender_id, recipient_id, kind, payload")
            .eq("call_id", callId)
            .order("created_at", { ascending: true })
            .then(({ data }) => {
              for (const row of data ?? []) queueSignal(row as SignalRow & { id?: string });
            });
        }, 1000);
        window.setTimeout(() => window.clearInterval(replay), 20000);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "The call could not start.");
      }
    })();

    const connections = pcs.current;
    const sentOffers = offered.current;
    return () => {
      cancelled = true;
      window.clearInterval(replay);
      void supabase.removeChannel(channel);
      connections.forEach((pc) => pc.close());
      connections.clear();
      sentOffers.clear();
    };
    // The peer list is handled below so this subscription is not torn down on every join.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, kind, me, placeCall]);

  useEffect(() => {
    const supabase = createClient();
    if (!iceReady) return;
    let cancelled = false;
    async function negotiate() {
      const peers = peerKey ? peerKey.split(",") : [];
      for (const peerId of peers) {
        if (cancelled || peerId === me || offered.current.has(peerId)) continue;
        const initiate = kind === "meeting" ? me < peerId : placeCall;
        if (!initiate) continue;
        const pc = pcs.current.get(peerId);
        if (pc) continue;
        const created = new RTCPeerConnection({ iceServers: iceServers.current });
        pcs.current.set(peerId, created);
        streamRef.current.getTracks().forEach((track) => created.addTrack(track, streamRef.current));
        created.onicecandidate = (event) => {
          if (!event.candidate) return;
          void supabase.from("chat_signals").insert({
            call_id: callId,
            sender_id: me,
            recipient_id: peerId,
            kind: "ice",
            payload: event.candidate.toJSON(),
          });
        };
        created.ontrack = (event) => {
          const remote = event.streams[0] ?? remoteStreams.current.get(peerId) ?? new MediaStream();
          if (!remote.getTracks().some((item) => item.id === event.track.id)) remote.addTrack(event.track);
          event.track.enabled = true;
          remoteStreams.current.set(peerId, remote);
          setRemotes((current) => ({ ...current, [peerId]: remote }));
          if (event.track.kind === "audio") setHearing(true);
        };
        created.onconnectionstatechange = () => {
          setStates((current) => ({ ...current, [peerId]: created.connectionState }));
        };
        offered.current.add(peerId);
        const offer = await created.createOffer();
        await created.setLocalDescription(offer);
        await supabase.from("chat_signals").insert({
          call_id: callId,
          sender_id: me,
          recipient_id: peerId,
          kind: "offer",
          payload: created.localDescription,
        });
      }
    }
    void negotiate();
    return () => {
      cancelled = true;
    };
    // peerKey changes only when someone joins or leaves, so the offer is not cancelled on every render.
  }, [peerKey, callId, kind, me, placeCall, iceReady]);

  async function toggleMute() {
    const next = !muted;
    localStream.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setMuted(next);
  }

  async function toggleCamera() {
    if (cameraOn) {
      localStream.getVideoTracks().forEach((track) => {
        track.enabled = false;
      });
      setCameraOn(false);
      return;
    }
    try {
      const camera = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      const track = camera.getVideoTracks()[0];
      if (!track) return;
      const existing = localStream.getVideoTracks()[0];
      if (existing) {
        localStream.removeTrack(existing);
        existing.stop();
      }
      localStream.addTrack(track);
      await Promise.all(
        [...pcs.current.values()].map(async (pc) => {
          const sender = pc.getSenders().find((item) => item.track?.kind === "video");
          if (sender) await sender.replaceTrack(track);
          else pc.addTrack(track, localStream);
        }),
      );
      setCameraOn(true);
    } catch (cause) {
      setError(permissionMessage(cause, "camera"));
    }
  }

  async function shareScreen() {
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      await Promise.all(
        [...pcs.current.values()].map(async (pc) => {
          const sender = pc.getSenders().find((item) => item.track?.kind === "video");
          if (sender) await sender.replaceTrack(track);
          else pc.addTrack(track, display);
        }),
      );
      setSharing(true);
      track.onended = () => {
        setSharing(false);
        const camera = localStream.getVideoTracks()[0];
        void Promise.all(
          [...pcs.current.values()].map(async (pc) => {
            const sender = pc.getSenders().find((item) => item.track?.kind === "video");
            if (sender) await sender.replaceTrack(camera ?? null);
          }),
        );
      };
    } catch (cause) {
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
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: next.deviceId } },
        audio: false,
      });
      const track = camera.getVideoTracks()[0];
      if (!track) return;
      const previous = localStream.getVideoTracks()[0];
      if (previous) {
        localStream.removeTrack(previous);
        previous.stop();
      }
      localStream.addTrack(track);
      await Promise.all(
        [...pcs.current.values()].map(async (pc) => {
          const sender = pc.getSenders().find((item) => item.track?.kind === "video");
          if (sender) await sender.replaceTrack(track);
        }),
      );
      setCameraOn(true);
    } catch (cause) {
      setError(permissionMessage(cause, "camera"));
    }
  }

  const clockStart = openedAt ?? startedAt;
  const elapsedMs = (startedAt ?? clockStart) ? now - new Date((startedAt ?? clockStart) as string).getTime() : 0;
  const elapsed = (startedAt ?? clockStart) ? formatDuration(elapsedMs) : "Calling";
  const minuteLabel = formatMinutes(elapsedMs);
  const connection = Object.values(states);
  const connectionLabel = connection.includes("connected")
    ? "Connected"
    : connection.includes("failed")
      ? "Connection failed"
      : connection.includes("connecting")
        ? "Connecting"
        : "Waiting";
  const others = party.length > 0 ? party : peerIds.map((userId) => ({ userId, state: "joined" }));
  const otherNames = others.map((person) => names[person.userId] ?? "Employee");
  const withLabel = otherNames.length === 0 ? "Waiting for someone to join" : otherNames.length <= 2 ? otherNames.join(" and ") : `${otherNames.slice(0, 2).join(", ")} +${otherNames.length - 2}`;
  const kindLabel = kind === "meeting" ? "Group meeting" : kind === "video" ? "Video call" : "Audio call";
  const waiting = others.filter((person) => person.state !== "joined");
  const stillRinging = peerIds.length === 0 && waiting.length > 0;

  async function playRemoteAudio() {
    const nodes = [...audioNodes.current.values()];
    const results = await Promise.all(nodes.map((node) => node.play().then(() => true).catch(() => false)));
    if (results.length > 0 && results.every(Boolean)) {
      setSoundBlocked(false);
      setHearing(true);
    }
  }

  return (
    <section className="relative flex h-full min-h-[24rem] flex-col bg-[#07101f] text-white">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-200">{outgoing ? "Outgoing" : "Incoming"} {kindLabel.toLowerCase()}</p>
          <p className="truncate text-base font-semibold">{otherNames.length > 0 ? `With ${withLabel}` : "Waiting for someone to join"}</p>
          <p className="text-xs text-sky-200">{stillRinging ? "Ringing" : connectionLabel}</p>
        </div>
        <p className="shrink-0 text-right text-xs text-slate-300">
          <span className="block text-lg font-semibold text-white">{elapsed}</span>
          {minuteLabel}
        </p>
      </header>
      <dl className="grid grid-cols-2 gap-2 border-b border-white/10 px-4 py-3 text-xs sm:grid-cols-4">
        <div><dt className="text-slate-400">Direction</dt><dd className="font-semibold">{outgoing ? "Outgoing" : "Incoming"}</dd></div>
        <div><dt className="text-slate-400">Date</dt><dd className="font-semibold">{clockStart ? formatCallDate(clockStart) : "—"}</dd></div>
        <div><dt className="text-slate-400">Start time</dt><dd className="font-semibold">{clockStart ? formatClock(clockStart) : "—"}</dd></div>
        <div><dt className="text-slate-400">Minutes</dt><dd className="font-semibold">{minuteLabel}</dd></div>
      </dl>
      {turnConfigured === false ? (
        <p className="bg-amber-500/15 px-4 py-2 text-xs leading-5 text-amber-100">
          A TURN server is not configured. This call uses a public STUN server only, so it can fail across different or restricted networks.
        </p>
      ) : null}
      {error ? <p className="bg-rose-500/20 px-4 py-2 text-xs text-rose-100">{error}</p> : null}
      {soundBlocked ? (
        <button type="button" onClick={() => void playRemoteAudio()} className="bg-sky-500 px-4 py-2 text-left text-sm font-semibold text-white">
          Tap here to hear the call. The browser blocked the sound.
        </button>
      ) : hearing ? (
        <p className="bg-emerald-500/15 px-4 py-2 text-xs text-emerald-100">Call audio is on. You should hear the other person now.</p>
      ) : peerIds.length > 0 ? (
        <p className="px-4 py-2 text-xs text-slate-300">Connecting call audio…</p>
      ) : null}
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2">
        {stillRinging ? (
          <div className="flex min-h-56 flex-col items-center justify-center gap-4 rounded-3xl bg-white/5 sm:col-span-2">
            <span className="relative flex size-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-sky-400/30" />
              <span className="relative flex size-20 items-center justify-center rounded-full bg-sky-500 text-2xl font-bold">{initials(otherNames[0] ?? "Employee")}</span>
            </span>
            <div className="text-center">
              <p className="text-xl font-semibold">{withLabel}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-sky-200">
                {kind === "video" ? <Video className="size-4" /> : <Phone className="size-4" />}
                Calling · waiting for them to accept
              </p>
            </div>
          </div>
        ) : null}
        <VideoTile label="You" stream={cameraOn || sharing ? localStream : null} muted emptyLabel={kind === "audio" ? "Audio" : "Camera off"} />
        {peerIds.map((peerId) => (
          <RemoteTile key={peerId} label={names[peerId] ?? "Employee"} stream={remotes[peerId] ?? null} state={states[peerId]} />
        ))}
        {peerIds.length === 0 && !stillRinging ? <p className="text-sm text-slate-300">Waiting for the other person to accept.</p> : null}
      </div>
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
        <CallButton label={muted ? "Unmute" : "Mute"} onClick={() => void toggleMute()}>
          {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
        </CallButton>
        {kind !== "audio" ? (
          <CallButton label={cameraOn ? "Camera off" : "Camera on"} onClick={() => void toggleCamera()}>
            {cameraOn ? <Video className="size-4" /> : <VideoOff className="size-4" />}
          </CallButton>
        ) : null}
        <CallButton label="Share screen" onClick={() => void shareScreen()}>
          <MonitorUp className="size-4" />
        </CallButton>
        {kind !== "audio" ? (
          <CallButton label="Switch camera" onClick={() => void switchCamera()}>
            <Video className="size-4" />
          </CallButton>
        ) : null}
        <button type="button" onClick={onLeave} className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold">
          <PhoneOff className="size-4" /> {kind === "meeting" ? "Leave" : "End"}
        </button>
        {onEndForEveryone ? (
          <button type="button" onClick={onEndForEveryone} className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold">
            End for everyone
          </button>
        ) : null}
      </footer>
      <div className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" aria-hidden="true">
        {Object.entries(remotes).map(([peerId, stream]) => (
          <RemoteAudio
            key={peerId}
            stream={stream}
            onNode={(node) => {
              if (node) audioNodes.current.set(peerId, node);
              else audioNodes.current.delete(peerId);
            }}
            onBlocked={() => setSoundBlocked(true)}
            onPlaying={() => {
              setSoundBlocked(false);
              setHearing(true);
            }}
          />
        ))}
      </div>
      <video ref={localVideoRef} autoPlay playsInline muted className="hidden" />
    </section>
  );
}

function VideoTile({ label, stream, muted, emptyLabel = "Camera off" }: { label: string; stream: MediaStream | null; muted?: boolean; emptyLabel?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <div className="relative min-h-40 overflow-hidden rounded-2xl bg-slate-900">
      {stream ? <video ref={ref} autoPlay playsInline muted={muted} className="h-full w-full object-cover" /> : <div className="flex h-full min-h-40 items-center justify-center text-sm text-slate-400">{emptyLabel}</div>}
      <span className="absolute bottom-2 left-2 rounded-full bg-black/50 px-2 py-0.5 text-xs">{label}</span>
    </div>
  );
}

function RemoteTile({ label, stream, state }: { label: string; stream: MediaStream | null; state?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  const hasVideo = stream?.getVideoTracks().some((track) => track.enabled) ?? false;
  return (
    <div className="relative min-h-40 overflow-hidden rounded-2xl bg-slate-900">
      {stream ? <video ref={ref} autoPlay playsInline muted className="h-full w-full object-cover" /> : null}
      {!hasVideo ? <div className="flex h-full min-h-40 items-center justify-center text-sm text-slate-300">{label}</div> : null}
      <span className="absolute bottom-2 left-2 rounded-full bg-black/50 px-2 py-0.5 text-xs">
        {label}{state ? ` · ${state}` : ""}
      </span>
    </div>
  );
}

function RemoteAudio({
  stream,
  onNode,
  onBlocked,
  onPlaying,
}: {
  stream: MediaStream;
  onNode: (node: HTMLAudioElement | null) => void;
  onBlocked: () => void;
  onPlaying: () => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const node = ref.current;
    onNode(node);
    if (!node) return;
    node.srcObject = stream;
    node.muted = false;
    node.volume = 1;
    void node.play().then(onPlaying).catch(onBlocked);
    return () => onNode(null);
    // Playback is retried from the call screen if the browser blocks the first attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline />;
}

function CallButton({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20">
      {children}
      {label}
    </button>
  );
}

function formatClock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatCallDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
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
