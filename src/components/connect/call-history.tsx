"use client";

import { MessageSquare, Phone, PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing, Video } from "lucide-react";
import type { ConnectCall, ConnectCallParticipant } from "@/lib/connect/types";

export type CallFacts = {
  relation: "incoming" | "outgoing" | "staff";
  direction: "Incoming" | "Outgoing" | "Staff";
  missed: boolean;
  date: string;
  start: string;
  end: string;
  minutes: string;
  person: string;
  from: string;
  to: string;
  kindLabel: string;
};

export function describeCall(call: ConnectCall, meId: string, names: Record<string, string>, now = 0): CallFacts {
  const involved = call.startedBy === meId || call.participants.some((person) => person.userId === meId);
  const outgoing = call.startedBy === meId;
  const missed = call.status === "missed" || (involved && !outgoing && call.status === "declined");
  const startIso = call.startedAt ?? call.createdAt;
  const connected = Boolean(call.startedAt);
  const from = names[call.startedBy] ?? "Employee";
  const to = othersLabel(call, call.startedBy, names);
  const relation: CallFacts["relation"] = !involved ? "staff" : outgoing ? "outgoing" : "incoming";
  return {
    relation,
    direction: relation === "staff" ? "Staff" : outgoing ? "Outgoing" : "Incoming",
    missed,
    date: formatCallDate(call.createdAt),
    start: formatClock(startIso),
    end: call.endedAt ? formatClock(call.endedAt) : call.status === "active" || call.status === "ringing" ? "Now" : "-",
    minutes: formatMinutes(call, connected, now),
    person: involved ? othersLabel(call, meId, names) : `${from} → ${to}`,
    from,
    to,
    kindLabel: call.kind === "video" ? "Video" : call.kind === "meeting" ? "Meeting" : "Audio",
  };
}

export type LiveCallActions = {
  onRejoin: (call: ConnectCall) => void;
  onEnd: (call: ConnectCall) => void;
  onAnswer?: (call: ConnectCall) => void;
  onMeetingChat?: (call: ConnectCall) => void;
};

export function isLiveCall(call: ConnectCall) {
  return call.status === "active" || call.status === "ringing";
}

export function LiveBadge({ call }: { call: ConnectCall }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
      <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
      {call.status === "ringing" ? "Ringing" : "Live"}
    </span>
  );
}

export function LiveButtons({ call, meId, actions }: { call: ConnectCall; meId: string; actions?: LiveCallActions }) {
  const state = call.participants.find((person) => person.userId === meId)?.state;
  if (!actions) return null;
  if (state === "ringing" && actions.onAnswer) {
    const answer = actions.onAnswer;
    return (
      <button type="button" onClick={() => answer(call)} className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
        <Phone className="size-3.5" /> Answer
      </button>
    );
  }
  if (state !== "joined") return null;
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => actions.onRejoin(call)} className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
        {call.kind === "video" ? <Video className="size-3.5" /> : <Phone className="size-3.5" />} Rejoin
      </button>
      <button type="button" onClick={() => actions.onEnd(call)} className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white">
        <PhoneOff className="size-3.5" /> {call.kind === "meeting" ? "Leave" : "End"}
      </button>
    </div>
  );
}

export function CallEventCard({ call, meId, names, now, onCallBack, liveActions }: { call: ConnectCall; meId: string; names: Record<string, string>; now: number; onCallBack: (call: ConnectCall) => void; liveActions?: LiveCallActions }) {
  const facts = describeCall(call, meId, names, now);
  const live = isLiveCall(call);
  return (
    <article className={`rounded-2xl border px-3 py-3 ${facts.missed ? "border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10" : live ? "border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/10" : "border-[var(--border)] bg-[var(--bg-elevated)]"}`}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full ${facts.missed ? "bg-rose-600 text-white" : live ? "bg-emerald-600 text-white" : "bg-[var(--accent)] text-white"}`}>
          <DirectionIcon direction={facts.direction} missed={facts.missed} />
        </span>
        <div className="min-w-[12rem] flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span>{call.kind === "meeting" ? `${facts.missed ? "Missed meeting" : "Meeting"}${call.title ? ` · ${call.title}` : ""} · ${facts.person}` : `${facts.missed ? "Missed" : facts.direction} ${facts.kindLabel.toLowerCase()} call · ${facts.person}`}</span>
            {live ? <LiveBadge call={call} /> : null}
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <Fact label="Date" value={facts.date} />
            <Fact label="Start time" value={facts.start} />
            <Fact label="End time" value={facts.end} />
            <Fact label="Minutes" value={facts.minutes} />
          </dl>
          {call.kind === "meeting" && liveActions?.onMeetingChat && call.participants.some((person) => person.userId === meId && person.joinedAt) ? (
            <button type="button" onClick={() => liveActions.onMeetingChat?.(call)} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)]">
              <MessageSquare className="size-3.5" /> Open meeting chat
            </button>
          ) : null}
        </div>
        {live ? (
          <LiveButtons call={call} meId={meId} actions={liveActions} />
        ) : (
          <button type="button" onClick={() => onCallBack(call)} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold">
            {call.kind === "video" ? <Video className="size-3.5" /> : <Phone className="size-3.5" />} Call
          </button>
        )}
      </div>
    </article>
  );
}

export function CallLogLine({ call, meId, names, now }: { call: ConnectCall; meId: string; names: Record<string, string>; now: number }) {
  const facts = describeCall(call, meId, names, now);
  return (
    <div className={`rounded-xl border px-3 py-2 text-xs ${isLiveCall(call) ? "border-emerald-500/60" : "border-[var(--border)]"}`}>
      <p className={`flex items-center gap-1.5 font-semibold ${facts.missed ? "text-rose-600" : ""}`}>
        {facts.missed ? "Missed" : facts.direction} · {facts.kindLabel}
        {isLiveCall(call) ? <LiveBadge call={call} /> : null}
      </p>
      <p className="truncate">{facts.person}</p>
      <p className="text-[var(--text-muted)]">Date {facts.date}</p>
      <p className="text-[var(--text-muted)]">Start {facts.start} · End {facts.end}</p>
      <p className="font-semibold">Minutes {facts.minutes}</p>
    </div>
  );
}

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--bg-card)] px-2 py-1.5">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</dt>
      <dd className="font-semibold text-[var(--text-primary)]">{value}</dd>
    </div>
  );
}

export function DirectionIcon({ direction, missed }: { direction: "Incoming" | "Outgoing" | "Staff"; missed: boolean }) {
  if (missed) return <PhoneMissed className="size-4" />;
  if (direction === "Incoming") return <PhoneIncoming className="size-4" />;
  return <PhoneOutgoing className="size-4" />;
}

function othersLabel(call: ConnectCall, exceptId: string, names: Record<string, string>) {
  const others = call.participants.filter((person) => person.userId !== exceptId).map((person) => names[person.userId] ?? "Employee");
  if (others.length > 0) return others.join(", ");
  if (call.startedBy !== exceptId) return names[call.startedBy] ?? "Employee";
  return "Employee";
}

export function participantSpan(person: ConnectCallParticipant, answeredAt: string | null) {
  if (!person.joinedAt) return "Did not join";
  if (!answeredAt) return "Not answered";
  const from = Math.max(new Date(person.joinedAt).getTime(), new Date(answeredAt).getTime());
  const start = formatClock(new Date(from).toISOString());
  if (!person.leftAt) return `Joined ${start}`;
  const seconds = Math.max(0, Math.round((new Date(person.leftAt).getTime() - from) / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const length = minutes < 1 ? `${rest} sec` : rest === 0 ? `${minutes} min` : `${minutes} min ${rest} sec`;
  return `Joined ${start} · left ${formatClock(person.leftAt)} · ${length}`;
}

function formatCallDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today, ${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function formatClock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatMinutes(call: ConnectCall, connected: boolean, now: number) {
  if (call.status === "ringing") return "Ringing";
  if (!connected) {
    if (!call.endedAt && call.status === "active") return "In progress";
    return call.status === "declined" ? "Declined" : "Missed";
  }
  const end = call.endedAt ? new Date(call.endedAt).getTime() : now;
  const totalSeconds = Math.max(0, Math.round((end - new Date(call.startedAt as string).getTime()) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (call.status === "active") return minutes < 1 ? `In progress · ${seconds} sec` : `In progress · ${minutes} min`;
  if (minutes < 1) return `${seconds} sec`;
  if (seconds === 0) return `${minutes} min`;
  return `${minutes} min ${seconds} sec`;
}
