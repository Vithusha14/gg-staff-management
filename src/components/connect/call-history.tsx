"use client";

import { useState } from "react";
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from "lucide-react";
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
    end: call.endedAt ? formatClock(call.endedAt) : call.status === "active" || call.status === "ringing" ? "Now" : "—",
    minutes: formatMinutes(call, connected, now),
    person: involved ? othersLabel(call, meId, names) : `${from} → ${to}`,
    from,
    to,
    kindLabel: call.kind === "video" ? "Video" : call.kind === "meeting" ? "Meeting" : "Audio",
  };
}

export function CallHistory({
  calls,
  meId,
  names,
  onOpen,
  onCallBack,
  now,
  everyone,
  needsSql,
}: {
  calls: ConnectCall[];
  meId: string;
  names: Record<string, string>;
  onOpen: (channelId: string) => void;
  onCallBack: (call: ConnectCall) => void;
  now: number;
  everyone: boolean;
  needsSql: boolean;
}) {
  const [filter, setFilter] = useState<"all" | "incoming" | "outgoing" | "missed" | "staff">("all");
  const rows = calls
    .map((call) => ({ call, facts: describeCall(call, meId, names, now) }))
    .filter((row) => {
      if (filter === "incoming") return row.facts.relation === "incoming";
      if (filter === "outgoing") return row.facts.relation === "outgoing";
      if (filter === "staff") return row.facts.relation === "staff";
      if (filter === "missed") return row.facts.missed;
      return true;
    });
  const incoming = calls.filter((call) => describeCall(call, meId, names, now).relation === "incoming").length;
  const outgoing = calls.filter((call) => describeCall(call, meId, names, now).relation === "outgoing").length;
  const missed = calls.filter((call) => describeCall(call, meId, names, now).missed).length;
  const staff = calls.length - incoming - outgoing;

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="border-b border-[var(--border)] px-4 py-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">Calls</p>
        <h2 className="text-lg font-bold">{everyone ? "All staff calls" : "Your calls"}</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {outgoing} outgoing · {incoming} incoming · {missed} missed{everyone ? ` · ${staff} other staff calls` : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-1">
          {(everyone ? (["all", "incoming", "outgoing", "missed", "staff"] as const) : (["all", "incoming", "outgoing", "missed"] as const)).map((item) => (
            <button key={item} type="button" onClick={() => setFilter(item)} className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${filter === item ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"}`}>
              {item}
            </button>
          ))}
        </div>
        {needsSql ? (
          <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
            Run supabase/migrations/20261219100000_gg_connect_call_history.sql so the admin list includes every staff call, with each person’s join and leave time.
          </p>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-sm text-[var(--text-muted)]">
            {calls.length === 0
              ? "No calls yet. Each finished call shows the date, start time, end time, incoming or outgoing, and the minutes."
              : "Nothing in this filter."}
          </p>
        ) : null}
        <ul>
          {rows.map(({ call, facts }) => (
            <li key={call.id} className="border-b border-[var(--border)] px-4 py-4">
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full ${facts.missed ? "bg-rose-600 text-white" : "bg-[var(--accent)] text-white"}`}>
                  <DirectionIcon direction={facts.direction} missed={facts.missed} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold">{facts.person}</p>
                    <p className={`text-sm font-semibold ${facts.missed ? "text-rose-600" : ""}`}>{facts.minutes}</p>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{facts.missed ? "Missed" : facts.direction} · {facts.kindLabel}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <Fact label="Date" value={facts.date} />
                    <Fact label="Start time" value={facts.start} />
                    <Fact label="End time" value={facts.end} />
                    <Fact label="Minutes" value={facts.minutes} />
                  </dl>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">From {facts.from} to {facts.to}</p>
                  {call.participants.length > 0 ? (
                    <ul className="mt-2 space-y-1">
                      {call.participants.map((person) => (
                        <li key={person.userId} className="text-xs text-[var(--text-secondary)]">
                          {names[person.userId] ?? "Employee"} · {person.state} · {participantSpan(person)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold" onClick={() => onOpen(call.channelId)}>Open chat</button>
                    <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-white" onClick={() => onCallBack(call)}>
                      {call.kind === "video" ? <Video className="size-3.5" /> : <Phone className="size-3.5" />} Call back
                    </button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function CallEventCard({ call, meId, names, now, onCallBack }: { call: ConnectCall; meId: string; names: Record<string, string>; now: number; onCallBack: (call: ConnectCall) => void }) {
  const facts = describeCall(call, meId, names, now);
  return (
    <article className={`rounded-2xl border px-3 py-3 ${facts.missed ? "border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10" : "border-[var(--border)] bg-[var(--bg-elevated)]"}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 flex size-9 items-center justify-center rounded-full ${facts.missed ? "bg-rose-600 text-white" : "bg-[var(--accent)] text-white"}`}>
          <DirectionIcon direction={facts.direction} missed={facts.missed} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{facts.missed ? "Missed" : facts.direction} {facts.kindLabel.toLowerCase()} call · {facts.person}</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <Fact label="Date" value={facts.date} />
            <Fact label="Start time" value={facts.start} />
            <Fact label="End time" value={facts.end} />
            <Fact label="Minutes" value={facts.minutes} />
          </dl>
        </div>
        <button type="button" onClick={() => onCallBack(call)} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold">
          {call.kind === "video" ? <Video className="size-3.5" /> : <Phone className="size-3.5" />} Call
        </button>
      </div>
    </article>
  );
}

export function CallLogLine({ call, meId, names, now }: { call: ConnectCall; meId: string; names: Record<string, string>; now: number }) {
  const facts = describeCall(call, meId, names, now);
  return (
    <div className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs">
      <p className={`font-semibold ${facts.missed ? "text-rose-600" : ""}`}>{facts.missed ? "Missed" : facts.direction} · {facts.kindLabel}</p>
      <p className="truncate">{facts.person}</p>
      <p className="text-[var(--text-muted)]">Date {facts.date}</p>
      <p className="text-[var(--text-muted)]">Start {facts.start} · End {facts.end}</p>
      <p className="font-semibold">Minutes {facts.minutes}</p>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--bg-card)] px-2 py-1.5">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</dt>
      <dd className="font-semibold text-[var(--text-primary)]">{value}</dd>
    </div>
  );
}

function DirectionIcon({ direction, missed }: { direction: "Incoming" | "Outgoing" | "Staff"; missed: boolean }) {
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

function participantSpan(person: ConnectCallParticipant) {
  if (!person.joinedAt) return "Did not join";
  const start = formatClock(person.joinedAt);
  if (!person.leftAt) return `Joined ${start}`;
  const seconds = Math.max(0, Math.round((new Date(person.leftAt).getTime() - new Date(person.joinedAt).getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const length = minutes < 1 ? `${rest} sec` : rest === 0 ? `${minutes} min` : `${minutes} min ${rest} sec`;
  return `Joined ${start} · left ${formatClock(person.leftAt)} · ${length}`;
}

function formatCallDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today, ${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function formatClock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatMinutes(call: ConnectCall, connected: boolean, now: number) {
  if (call.status === "ringing") return "Ringing";
  if (!connected) {
    if (!call.endedAt) return call.status === "active" ? "In progress" : "Missed";
    const rang = Math.max(0, Math.round((new Date(call.endedAt).getTime() - new Date(call.createdAt).getTime()) / 60000));
    return rang < 1 ? "Missed · under 1 min" : `Missed · rang ${rang} min`;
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
