"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Camera,
  CircleStop,
  Copy,
  Crosshair,
  Expand,
  Focus,
  Mail,
  MapPin,
  MessageSquare,
  MonitorUp,
  Paperclip,
  Phone,
  Send,
  UsersRound,
  Video,
} from "lucide-react";
import {
  connectMailAccountAction,
  ensureDefaultChannelsAction,
  openOrCreateDmAction,
  sendCommMessageAction,
} from "@/app/comms-actions";
import { COMMS_AND_DOCUMENTS_SETUP_SQL } from "@/lib/comms/setup-sql";

export type HubChannel = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  description?: string | null;
};

export type HubMessage = {
  id: string;
  channel_id: string;
  author_id: string;
  author_name: string;
  body: string;
  message_type: string;
  created_at: string;
};

export type HubTeammate = {
  id: string;
  name: string;
  role: string;
  email?: string | null;
};

export type HubMailAccount = {
  id: string;
  email_address: string;
  provider: string;
  status: string;
};

function openTeamsShare(text: string) {
  const url = `https://teams.microsoft.com/share?msgText=${encodeURIComponent(text.slice(0, 1800))}&href=${encodeURIComponent(typeof window !== "undefined" ? window.location.href : "")}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

function openTeamsChat(emails: string[], topic?: string) {
  const users = emails.filter(Boolean).join(",");
  if (!users) {
    window.open("https://teams.microsoft.com/_#/conversations/48:notes?ctx=chat", "_blank", "noopener,noreferrer");
    return;
  }
  const qs = new URLSearchParams({ users });
  if (topic) qs.set("topicName", topic.slice(0, 80));
  window.open(`https://teams.microsoft.com/l/chat/0/0?${qs.toString()}`, "_blank", "noopener,noreferrer");
}

function openTeamsMeet(subject: string) {
  const qs = new URLSearchParams({ subject: subject.slice(0, 120), startTime: new Date().toISOString() });
  window.open(`https://teams.microsoft.com/l/meeting/new?${qs.toString()}`, "_blank", "noopener,noreferrer");
}

async function captureDisplayFrame(): Promise<{ dataUrl: string; width: number; height: number }> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 5 },
    audio: false,
  });
  try {
    const track = stream.getVideoTracks()[0];
    if (!track) throw new Error("No screen track");
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 250));
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(width, 1600);
    canvas.height = Math.round((canvas.width / width) * height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    return { dataUrl, width: canvas.width, height: canvas.height };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

async function captureWebcamFrame(): Promise<{ dataUrl: string; width: number; height: number }> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 350));
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(video, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL("image/jpeg", 0.8), width, height };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

type Props = {
  roleLabel: string;
  currentUserId: string;
  currentUserName: string;
  channels: HubChannel[];
  messages: HubMessage[];
  teammates: HubTeammate[];
  mailAccounts: HubMailAccount[];
  setupNeeded?: boolean;
  /** When true, hide the top “Communications Hub” chrome (used inside Communication Centre). */
  embedded?: boolean;
};

function fmt(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function CommunicationsHub({
  roleLabel,
  currentUserId,
  currentUserName,
  channels,
  messages,
  teammates,
  mailAccounts,
  setupNeeded,
  embedded = false,
}: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyTool, setBusyTool] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [waImport, setWaImport] = useState("");
  const [showWa, setShowWa] = useState(false);
  const [showMail, setShowMail] = useState(false);
  const [mailEmail, setMailEmail] = useState("");
  const [mailProvider, setMailProvider] = useState<"gmail" | "outlook" | "imap" | "webmail">("gmail");
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);

  const channelList = useMemo(
    () => channels.filter((c) => c.kind === "channel" || c.kind === "mail"),
    [channels],
  );
  const dmChannels = useMemo(() => channels.filter((c) => c.kind === "dm"), [channels]);
  const [activeId, setActiveId] = useState(channelList[0]?.id ?? channels[0]?.id ?? "");

  useEffect(() => {
    if (!activeId && (channelList[0]?.id || channels[0]?.id)) {
      setActiveId(channelList[0]?.id ?? channels[0]?.id ?? "");
    }
  }, [activeId, channelList, channels]);

  const active = channels.find((c) => c.id === activeId) ?? null;
  // Hide tool/system activity logs from the chat feed (screenshot, webcam, share, etc.)
  const HIDDEN_FEED_TYPES = new Set([
    "screenshot",
    "webcam",
    "screen_share",
    "recording",
    "system",
  ]);
  const thread = messages
    .filter((m) => m.channel_id === activeId && !HIDDEN_FEED_TYPES.has(m.message_type))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const filteredTeammates = teammates.filter(
    (t) =>
      t.id !== currentUserId &&
      (!query || t.name.toLowerCase().includes(query.toLowerCase())),
  );

  const weekCount = messages.filter((m) => {
    const d = new Date(m.created_at).getTime();
    return Date.now() - d < 7 * 24 * 3600 * 1000;
  }).length;

  function run(label: string, fn: () => Promise<{ ok: boolean; message: string; id?: string }>) {
    setNotice(null);
    start(async () => {
      const res = await fn();
      setNotice(res.message);
      if (res.ok) {
        if (res.id && label === "dm") setActiveId(res.id);
        router.refresh();
      }
    });
  }

  function send(
    type: Parameters<typeof sendCommMessageAction>[0]["messageType"],
    body: string,
    meta?: Record<string, unknown>,
    opts?: { openTeams?: boolean },
  ) {
    if (!activeId || !body.trim()) {
      setNotice("Select a channel first, then try again.");
      return;
    }
    run("msg", () =>
      sendCommMessageAction({
        channelId: activeId,
        body: body.trim(),
        messageType: type,
        meta,
      }),
    );
    setDraft("");
    if (opts?.openTeams) openTeamsShare(body.trim());
  }

  const teamEmails = useMemo(
    () =>
      teammates
        .filter((t) => t.id !== currentUserId && t.email)
        .map((t) => String(t.email))
        .slice(0, 20),
    [teammates, currentUserId],
  );

  async function shareLocation() {
    if (!navigator.geolocation) {
      setNotice("Location is not available in this browser.");
      return;
    }
    setBusyTool("location");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const maps = `https://www.google.com/maps?q=${latitude},${longitude}`;
        const body = `${currentUserName} shared location: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}\n${maps}`;
        send("location", body, { latitude, longitude, maps }, { openTeams: true });
        setBusyTool(null);
      },
      () => {
        setNotice("Location permission denied. Allow location in the browser and retry.");
        setBusyTool(null);
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  async function takeScreenshotNote() {
    setBusyTool("screenshot");
    try {
      const shot = await captureDisplayFrame();
      setPreviewUrl(shot.dataUrl);
      openTeamsShare(`Screenshot ready (${shot.width}×${shot.height}) from ${currentUserName}`);
      setNotice("Screenshot captured. Opening Teams to share - not posted in channel chat.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Screenshot cancelled or blocked.");
    } finally {
      setBusyTool(null);
    }
  }

  async function webcamSnap() {
    setBusyTool("webcam");
    try {
      const shot = await captureWebcamFrame();
      setPreviewUrl(shot.dataUrl);
      openTeamsShare(`Webcam snap from ${currentUserName}`);
      setNotice("Webcam snap ready. Opening Teams to share - not posted in channel chat.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Webcam permission denied or unavailable.");
    } finally {
      setBusyTool(null);
    }
  }

  async function screenShare() {
    setBusyTool("share");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const track = stream.getVideoTracks()[0];
      openTeamsMeet(`GG screen share · ${active?.name || "team"} · ${currentUserName}`);
      setNotice("Opening Teams meeting for screen share.");
      track?.addEventListener("ended", () => {
        stream.getTracks().forEach((t) => t.stop());
        setNotice("Screen share ended.");
      });
      setTimeout(() => stream.getTracks().forEach((t) => t.stop()), 1500);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Screen share cancelled.");
    } finally {
      setBusyTool(null);
    }
  }

  async function recordScreen() {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    setBusyTool("record");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 },
        audio: true,
      });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordChunksRef.current, { type: mime });
        const localUrl = URL.createObjectURL(blob);
        setPreviewUrl(localUrl);
        openTeamsShare(`Screen recording from ${currentUserName} (${Math.round(blob.size / 1024)} KB)`);
        setNotice("Recording saved locally. Opening Teams - not posted in channel chat.");
        recordStreamRef.current?.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        setBusyTool(null);
      };
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      });
      recorder.start(1000);
      setRecording(true);
      setNotice("Recording… click Stop Recording when done.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Screen recording cancelled.");
      setBusyTool(null);
      setRecording(false);
    }
  }

  function connectTeamsChat() {
    openTeamsChat(teamEmails, `GG · ${active?.name || "team"}`);
    setNotice(teamEmails.length ? "Opening Microsoft Teams chat." : "Opening Microsoft Teams.");
  }

  function connectTeamsMeet() {
    openTeamsMeet(`GG ${active?.name || "team"} · ${currentUserName}`);
    setNotice("Opening Microsoft Teams meeting.");
  }

  function summarizeThread() {
    if (!thread.length) {
      setAiNote("No messages to summarize yet.");
      return;
    }
    const last = thread.slice(-8).map((m) => `${m.author_name}: ${m.body}`).join("\n");
    setAiNote(`Summary of latest ${Math.min(8, thread.length)} messages:\n${last}`);
  }

  const shell = fullscreen ? "fixed inset-0 z-50 overflow-auto bg-[var(--bg-app)] p-4" : "space-y-4";

  return (
    <div className={shell}>
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        {!embedded ? (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <MessageSquare className="size-5 text-sky-600" aria-hidden />
                <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                  Communications Hub
                </h1>
              </div>
              <p className="mt-1 max-w-2xl text-sm font-medium text-[var(--text-secondary)]">
                Team messaging, screen capture, location sharing, and Microsoft Teams connect.
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
                {roleLabel} · {currentUserName}
              </p>
            </div>
            <div className="flex gap-6 text-right">
              <div>
                <p className="text-2xl font-semibold text-[var(--text-primary)]">{teammates.length}</p>
                <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">Team members</p>
              </div>
              <div>
                <p className="text-2xl font-semibold text-[var(--text-primary)]">{channelList.length}</p>
                <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">Channels</p>
              </div>
              <div>
                <p className="text-2xl font-semibold text-[var(--text-primary)]">{weekCount}</p>
                <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">Msgs this week</p>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Team messaging</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Internal channels, DMs, screen share, and Teams tools.
            </p>
          </div>
        )}

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            disabled={pending || Boolean(busyTool)}
            onClick={() => void screenShare()}
            className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-left shadow-sm transition hover:border-teal-400 hover:bg-teal-50 disabled:opacity-60"
          >
            <span className="grid size-10 place-items-center rounded-lg bg-teal-600 text-white">
              <MonitorUp className="size-5" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold text-[var(--text-primary)]">Share Screen</span>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)]">Live screen share via browser</span>
            </span>
          </button>
          <button
            type="button"
            disabled={pending || Boolean(busyTool)}
            onClick={() => void recordScreen()}
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left shadow-sm transition disabled:opacity-60 ${
              recording
                ? "border-rose-400 bg-rose-50 hover:bg-rose-100"
                : "border-[var(--border)] bg-[var(--bg-card)] hover:border-indigo-400 hover:bg-indigo-50"
            }`}
          >
            <span
              className={`grid size-10 place-items-center rounded-lg text-white ${
                recording ? "bg-rose-600" : "bg-indigo-600"
              }`}
            >
              {recording ? <CircleStop className="size-5" aria-hidden /> : <Video className="size-5" aria-hidden />}
            </span>
            <span>
              <span className={`block text-sm font-semibold ${recording ? "text-rose-950" : "text-[var(--text-primary)]"}`}>
                {recording ? "Stop Recording" : "Record Screen"}
              </span>
              <span className={`block text-[11px] font-medium ${recording ? "text-rose-800" : "text-[var(--text-secondary)]"}`}>
                {recording ? "Recording in progress - click to stop" : "Capture a screen recording clip"}
              </span>
            </span>
          </button>
          <button
            type="button"
            disabled={pending || Boolean(busyTool)}
            onClick={() => void takeScreenshotNote()}
            className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-left shadow-sm transition hover:border-amber-400 hover:bg-amber-50 disabled:opacity-60"
          >
            <span className="grid size-10 place-items-center rounded-lg bg-amber-600 text-white">
              <Camera className="size-5" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold text-[var(--text-primary)]">Screenshot</span>
              <span className="block text-[11px] font-medium text-[var(--text-secondary)]">Capture and share via Teams</span>
            </span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { label: "Import WhatsApp Chat", onClick: () => setShowWa((v) => !v), className: "border-emerald-300 bg-emerald-50 text-emerald-900" },
            { label: "Webcam Snap", onClick: () => void webcamSnap(), className: "border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900", icon: Camera },
            { label: "Share My Location", onClick: () => void shareLocation(), className: "border-sky-300 bg-sky-50 text-sky-900", icon: MapPin },
            { label: "Teams Chat", onClick: connectTeamsChat, className: "border-purple-300 bg-purple-50 text-purple-900", icon: UsersRound },
            { label: "Teams Meet", onClick: connectTeamsMeet, className: "border-sky-500 bg-sky-500 text-white", icon: Video },
            { label: "Analytics", onClick: () => setAiNote(`This week: ${weekCount} messages across ${channelList.length} channels.`), className: "border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)]", icon: BarChart3 },
            { label: focusMode ? "Exit Focus" : "Focus", onClick: () => setFocusMode((v) => !v), className: "border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)]", icon: Focus },
            { label: fullscreen ? "Exit full screen" : "Full screen", onClick: () => setFullscreen((v) => !v), className: "border-sky-500 bg-sky-500 text-white", icon: Expand },
            { label: "Email Hub", onClick: () => setShowMail((v) => !v), className: "border-violet-300 bg-violet-50 text-violet-900", icon: Mail },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              disabled={pending || Boolean(busyTool)}
              onClick={btn.onClick}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold disabled:opacity-60 ${btn.className}`}
            >
              {"icon" in btn && btn.icon ? <btn.icon className="size-3.5" aria-hidden /> : null}
              {btn.label}
            </button>
          ))}
        </div>
      </header>

      {setupNeeded ? (
        <div className="rounded-xl border border-amber-300 bg-amber-100 p-4 text-sm font-medium text-amber-950">
          <p className="font-semibold">Database setup required</p>
          <p className="mt-1 text-amber-950/90">
            Run the Communications &amp; Documents SQL in Supabase, then refresh. You can also click Seed channels after applying SQL.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-950"
              onClick={async () => {
                await navigator.clipboard.writeText(COMMS_AND_DOCUMENTS_SETUP_SQL);
                setNotice("Setup SQL copied.");
              }}
            >
              <Copy className="size-3.5" /> Copy SQL
            </button>
            <button
              type="button"
              className="inline-flex h-9 items-center rounded-lg bg-sky-500 px-3 text-xs font-semibold text-white hover:bg-sky-600"
              onClick={() => run("seed", () => ensureDefaultChannelsAction())}
            >
              Seed channels
            </button>
          </div>
        </div>
      ) : null}

      {notice ? <p className="text-xs font-medium text-[var(--text-secondary)]">{busyTool ? `${busyTool}: ${notice}` : notice}</p> : null}
      {previewUrl ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--text-primary)]">Latest capture preview</p>
            <button type="button" className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]" onClick={() => setPreviewUrl(null)}>
              Dismiss
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Capture preview" className="max-h-56 rounded-lg border border-[var(--border)] object-contain" />
        </div>
      ) : null}

      {showWa ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Import WhatsApp chat</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">Paste exported chat lines. They are stored as WhatsApp import messages in the active channel.</p>
          <textarea
            className="mt-2 min-h-28 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
            value={waImport}
            onChange={(e) => setWaImport(e.target.value)}
            placeholder="Paste WhatsApp export…"
          />
          <button
            type="button"
            className="mt-2 h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white"
            disabled={pending || !activeId}
            onClick={() => {
              if (!waImport.trim()) return;
              send("whatsapp_import", waImport.trim(), { imported_by: currentUserName });
              setWaImport("");
              setShowWa(false);
            }}
          >
            Save import to database
          </button>
        </div>
      ) : null}

      {showMail ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Add mailbox</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Yes - you can register Gmail, Outlook, IMAP, or @global-guidance.lk webmail here. Addresses are saved in the database (OAuth/IMAP sync can be connected next without removing this UI).
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
            <select
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              value={mailProvider}
              onChange={(e) => setMailProvider(e.target.value as typeof mailProvider)}
            >
              <option value="gmail">Gmail</option>
              <option value="outlook">Outlook</option>
              <option value="imap">IMAP</option>
              <option value="webmail">Webmail</option>
            </select>
            <input
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              placeholder="you@global-guidance.lk"
              value={mailEmail}
              onChange={(e) => setMailEmail(e.target.value)}
            />
            <button
              type="button"
              className="h-10 rounded-lg bg-violet-600 px-4 text-sm font-semibold text-white"
              disabled={pending}
              onClick={() =>
                run("mail", () =>
                  connectMailAccountAction({
                    provider: mailProvider,
                    email: mailEmail,
                    displayName: currentUserName,
                  }),
                )
              }
            >
              Save mailbox
            </button>
          </div>
          <ul className="mt-3 space-y-1 text-xs text-[var(--text-muted)]">
            {mailAccounts.length === 0 ? <li>No mailboxes connected yet.</li> : null}
            {mailAccounts.map((m) => (
              <li key={m.id}>
                {m.provider} · {m.email_address} · {m.status}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={`grid gap-3 ${focusMode ? "lg:grid-cols-1" : "xl:grid-cols-[16rem_minmax(0,1fr)_16rem]"}`}>
        {!focusMode ? (
          <aside className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
            <input
              className="mb-3 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
              placeholder="Search messages & people…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Channels</p>
            <ul className="mb-3 space-y-0.5">
              {channelList.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium ${
                      activeId === c.id ? "bg-sky-100 text-sky-900" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    {c.kind === "mail" ? "Email Hub" : `#${c.name}`}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Direct messages</p>
            <ul className="space-y-0.5">
              {filteredTeammates.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    onClick={() => run("dm", () => openOrCreateDmAction(t.id))}
                  >
                    {t.name}
                    <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">{t.role}</span>
                  </button>
                </li>
              ))}
              {dmChannels.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`w-full rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      activeId === c.id ? "bg-sky-100 text-sky-900" : "text-[var(--text-muted)]"
                    }`}
                  >
                    Open DM thread
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        ) : null}

        <section className="flex min-h-[28rem] flex-col rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {active?.kind === "mail" ? "Email Hub" : active?.kind === "dm" ? "Direct message" : active ? `#${active.name}` : "Select a channel"}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">{active?.description || "Team conversation"}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="rounded-lg border border-[var(--border)] p-2 text-emerald-700"
                title="Teams voice / chat"
                onClick={connectTeamsChat}
              >
                <Phone className="size-4" />
              </button>
              <button
                type="button"
                className="rounded-lg border border-[var(--border)] p-2 text-sky-700"
                title="Teams video meeting"
                onClick={connectTeamsMeet}
              >
                <Video className="size-4" />
              </button>
              <button
                type="button"
                className="rounded-lg border border-[var(--border)] p-2 text-[var(--text-secondary)]"
                title="Share screen + Teams"
                onClick={() => void screenShare()}
              >
                <MonitorUp className="size-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {!thread.length ? (
              <p className="py-16 text-center text-sm text-[var(--text-muted)]">
                No messages yet - send a message or import a WhatsApp archive to save history here.
              </p>
            ) : (
              thread.map((m) => (
                <article key={m.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{m.author_name}</p>
                    <p className="text-[10px] text-[var(--text-muted)]">{fmt(m.created_at)}</p>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{m.body}</p>
                  {m.message_type !== "text" ? (
                    <p className="mt-1 text-[10px] uppercase tracking-wide text-[var(--text-muted)]">{m.message_type.replace(/_/g, " ")}</p>
                  ) : null}
                </article>
              ))
            )}
          </div>

          <div className="border-t border-[var(--border)] p-3">
            <div className="flex items-end gap-2">
              <div className="flex gap-1">
                <button type="button" className="rounded-lg p-2 text-[var(--text-muted)]" title="Attach note" onClick={() => setDraft((d) => `${d}${d ? "\n" : ""}[attachment]`)}>
                  <Paperclip className="size-4" />
                </button>
                <button type="button" className="rounded-lg p-2 text-[var(--text-muted)]" title="Location" onClick={shareLocation}>
                  <Crosshair className="size-4" />
                </button>
              </div>
              <textarea
                className="min-h-11 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                placeholder="Write a message…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send("text", draft);
                  }
                }}
              />
              <button
                type="button"
                disabled={pending || !draft.trim() || !activeId}
                className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => send("text", draft)}
              >
                <Send className="size-4" />
                Send
              </button>
            </div>
          </div>
        </section>

        {!focusMode ? (
          <aside className="space-y-3">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Shared files</h3>
              <p className="mt-2 text-sm text-[var(--text-muted)]">No files shared yet. Attachment notes appear in the thread when logged.</p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">AI assistant</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {["Summarize", "Draft reply", "Find urgent"].map((a) => (
                  <button
                    key={a}
                    type="button"
                    className="rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    onClick={() => {
                      if (a === "Summarize") summarizeThread();
                      else if (a === "Draft reply") setDraft((d) => d || "Thanks for the update - I will follow up and confirm next steps.");
                      else setAiNote(thread.filter((m) => /urgent|asap|priority/i.test(m.body)).map((m) => m.body).join("\n") || "No urgent keywords found in this thread.");
                    }}
                  >
                    {a}
                  </button>
                ))}
              </div>
              {aiNote ? <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-muted)]">{aiNote}</p> : null}
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">This week</h3>
              <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{weekCount}</p>
              <p className="text-xs text-[var(--text-muted)]">Messages saved</p>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">{mailAccounts.length} mailbox(es) linked</p>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
