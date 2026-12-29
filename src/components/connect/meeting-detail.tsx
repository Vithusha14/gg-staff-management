"use client";

import { useEffect, useState } from "react";
import { Activity, MessageSquare, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { ConnectCall } from "@/lib/connect/types";
import type { MeetingMessage } from "@/components/connect/meeting-chat";

type Detail = {
  title: string;
  agenda: string | null;
  groupName: string | null;
  status: string;
  organiserId: string;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  events: { id: string; actorId: string | null; kind: string; createdAt: string }[];
  messages: MeetingMessage[];
  speaking: { userId: string; lines: number; words: number }[];
};

const EVENT_LABELS: Record<string, string> = {
  created: "started the meeting",
  invited: "was invited",
  joined: "joined",
  declined: "declined",
  missed: "did not answer",
  left: "left",
  ended: "ended the meeting",
  muted: "muted their microphone",
  unmuted: "unmuted their microphone",
  camera_on: "turned the camera on",
  camera_off: "turned the camera off",
  screen_on: "started sharing their screen",
  screen_off: "stopped sharing their screen",
  reconnected: "reconnected",
};

function time(iso: string | null) {
  return iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }) : "-";
}

function length(from: number, to: number) {
  const seconds = Math.max(0, Math.round((to - from) / 1000));
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return `${seconds} sec`;
  return seconds % 60 ? `${minutes} min ${seconds % 60} sec` : `${minutes} min`;
}

function count(value: number, label: string) {
  return `${value} ${label}${value === 1 ? "" : "s"}`;
}

export function MeetingDetail({ call, names, now }: { call: ConnectCall; names: Record<string, string>; now: number }) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"people" | "activity" | "chat">("people");
  const live = call.status === "active" || call.status === "ringing";

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    const load = () => {
      void supabase.rpc("chat_admin_meeting_detail", { target: call.id }).then(({ data: result, error: rpcError }) => {
        if (cancelled) return;
        if (rpcError || !result) setError(/chat_admin_meeting_detail|schema cache/i.test(rpcError?.message ?? "") ? "Run supabase/migrations/20261228107000_gg_connect_meetings_transcripts.sql to see meeting details." : rpcError?.message ?? "Meeting details could not be loaded.");
        else setData(result as Detail);
      });
    };
    load();
    const timer = live ? window.setInterval(load, 5000) : 0;
    window.addEventListener("gg-call-records-changed", load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("gg-call-records-changed", load);
    };
  }, [call.id, live]);

  if (!data) return <p className="mt-3 text-xs text-[var(--text-muted)]">{error ?? "Loading meeting details…"}</p>;

  const name = (id: string | null) => (id && names[id]) || "Employee";
  const joined = call.participants.filter((person) => person.joinedAt);
  const shares = data.events.filter((event) => event.kind === "screen_on").length;
  const totalWords = data.speaking.reduce((sum, item) => sum + Number(item.words), 0);
  const end = data.endedAt ? new Date(data.endedAt).getTime() : now;

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--accent)]">Meeting details</p>
        <p className="text-sm font-bold">{data.title}</p>
        <p className="text-xs text-[var(--text-secondary)]">
          Organised by {name(data.organiserId)}{data.groupName ? ` · Group: ${data.groupName}` : ""} · <span className="capitalize">{data.status}</span>
        </p>
        <p className="text-xs text-[var(--text-muted)]">
          Created {new Date(data.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
          {data.startedAt ? ` · Started ${time(data.startedAt)}` : ""}
          {data.endedAt ? ` · Ended ${time(data.endedAt)}` : ""}
        </p>
        {data.agenda ? <p className="mt-2 whitespace-pre-wrap rounded-xl bg-[var(--bg-card)] px-3 py-2 text-sm leading-6">{data.agenda}</p> : null}
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Tile label="Attendance" value={`${joined.length} of ${call.participants.length}`} />
        <Tile label="Duration" value={data.startedAt ? length(new Date(data.startedAt).getTime(), end) : "Not started"} />
        <Tile label="Chat messages" value={String(data.messages.length)} />
        <Tile label="Screen shares" value={String(shares)} />
      </dl>
      <div className="flex flex-wrap gap-1">
        {([["people", "Participants", Users], ["activity", "Activity", Activity], ["chat", "Meeting chat", MessageSquare]] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${tab === key ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-card)] text-[var(--text-secondary)]"}`}>
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
      </div>
      {tab === "people" ? (
        <ul className="space-y-2">
          {call.participants.map((person) => {
            const spoken = data.speaking.find((item) => item.userId === person.userId);
            const posted = data.messages.filter((message) => message.senderId === person.userId).length;
            const own = data.events.filter((event) => event.actorId === person.userId);
            const from = person.joinedAt ? Math.max(new Date(person.joinedAt).getTime(), data.startedAt ? new Date(data.startedAt).getTime() : 0) : 0;
            const to = person.leftAt ? new Date(person.leftAt).getTime() : end;
            return (
              <li key={person.userId} className="rounded-xl bg-[var(--bg-card)] px-3 py-2 text-xs">
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-semibold">{name(person.userId)}{person.userId === data.organiserId ? " · Organiser" : ""}</p>
                  <p className={person.joinedAt ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600"}>{person.joinedAt ? (person.leftAt ? "Attended" : "In meeting") : person.state === "declined" ? "Declined" : person.state === "ringing" ? "Ringing" : "Did not join"}</p>
                </div>
                {person.joinedAt ? (
                  <p className="mt-1 text-[var(--text-secondary)]">
                    {time(person.joinedAt)} to {person.leftAt ? time(person.leftAt) : "now"} · {length(from, to)} · {count(posted, "message")} · {count(own.filter((event) => event.kind === "screen_on").length, "screen share")}
                    {spoken && totalWords ? ` · ${Math.round((Number(spoken.words) / totalWords) * 100)}% of speaking` : ""}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {tab === "activity" ? (
        data.events.length ? (
          <ol className="max-h-72 space-y-1.5 overflow-y-auto border-l border-[var(--border)] pl-3 text-xs">
            {data.events.map((event) => (
              <li key={event.id}>
                <span className="mr-2 tabular-nums text-[var(--text-muted)]">{time(event.createdAt)}</span>
                {event.kind === "ended" && !event.actorId ? <span className="font-semibold">Meeting ended</span> : (
                  <><span className="font-semibold">{name(event.actorId)}</span> {EVENT_LABELS[event.kind] ?? event.kind}</>
                )}
              </li>
            ))}
          </ol>
        ) : <p className="text-xs text-[var(--text-muted)]">No activity was logged for this meeting.</p>
      ) : null}
      {tab === "chat" ? (
        data.messages.length ? (
          <ol className="max-h-72 space-y-2 overflow-y-auto">
            {data.messages.map((message) => (
              <li key={message.id} className="rounded-xl bg-[var(--bg-card)] px-3 py-2">
                <p className="text-xs font-semibold">{name(message.senderId)} <span className="ml-1 font-normal text-[var(--text-muted)]">{time(message.createdAt)}</span></p>
                <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p>
              </li>
            ))}
          </ol>
        ) : <p className="text-xs text-[var(--text-muted)]">No messages were sent in this meeting.</p>
      ) : null}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--bg-card)] px-2 py-1.5">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
