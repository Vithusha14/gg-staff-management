"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, Headphones, MessageSquare, Phone, Plus, Search, Users, Video } from "lucide-react";
import { DirectionIcon, Fact, LiveBadge, LiveButtons, describeCall, isLiveCall, participantSpan, type LiveCallActions } from "@/components/connect/call-history";
import { CallRecord, clock } from "@/components/connect/call-record";
import { initials } from "@/components/connect/incoming-call-card";
import { MeetingDetail } from "@/components/connect/meeting-detail";
import { createClient } from "@/lib/supabase/client";
import { parseBootstrap, type ConnectCall } from "@/lib/connect/types";

type PersonSummary = {
  userId: string;
  name: string | null;
  role: string | null;
  total: number;
  outgoing: number;
  incoming: number;
  missed: number;
  recorded: number;
  meetings: number;
  talkMs: number;
  lastAt: string;
};

type View = "people" | "meetings" | "all";
type Filter = "all" | "live" | "incoming" | "outgoing" | "missed" | "recorded";

const PAGE = 50;
const ROLE_LABELS: Record<string, string> = { admin: "Admin", hr_manager: "HR", staff: "Staff", student: "Student" };

function took(call: ConnectCall, userId: string) {
  return call.participants.some((person) => person.userId === userId && !(person.state === "left" && !person.joinedAt));
}

function talkTime(ms: number) {
  const minutes = Math.round(ms / 60000);
  if (ms <= 0) return "0 min";
  if (minutes < 1) return "<1 min";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function localSummary(calls: ConnectCall[], meId: string, everyone: boolean, names: Record<string, string>, roles: Record<string, string>) {
  const map = new Map<string, PersonSummary>();
  for (const call of calls) {
    for (const person of call.participants) {
      if (!took(call, person.userId) || (!everyone && person.userId === meId)) continue;
      const item = map.get(person.userId) ?? { userId: person.userId, name: names[person.userId] ?? null, role: roles[person.userId] ?? null, total: 0, outgoing: 0, incoming: 0, missed: 0, recorded: 0, meetings: 0, talkMs: 0, lastAt: call.createdAt };
      item.total += 1;
      if (call.startedBy === person.userId) item.outgoing += 1;
      else item.incoming += 1;
      if (call.status === "missed" || person.state === "missed" || person.state === "declined") item.missed += 1;
      if ((call.recordingMs ?? 0) > 0) item.recorded += 1;
      if (call.kind === "meeting") item.meetings += 1;
      if (call.startedAt && call.endedAt && person.joinedAt) item.talkMs += Math.max(0, Date.parse(call.endedAt) - Date.parse(call.startedAt));
      if (Date.parse(call.createdAt) > Date.parse(item.lastAt)) item.lastAt = call.createdAt;
      map.set(person.userId, item);
    }
  }
  return [...map.values()].sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));
}

export function CallHistory({
  calls,
  meId,
  names,
  roles = {},
  onOpen,
  onCallBack,
  onNewMeeting,
  now,
  everyone,
  needsSql,
  isAdmin = false,
  isStudent = false,
  recordsReady = false,
  onMore = null,
  onChanged = () => undefined,
  liveActions,
}: {
  liveActions?: LiveCallActions;
  isAdmin?: boolean;
  isStudent?: boolean;
  recordsReady?: boolean;
  onMore?: (() => void) | null;
  onChanged?: () => void;
  onNewMeeting?: () => void;
  roles?: Record<string, string>;
  calls: ConnectCall[];
  meId: string;
  names: Record<string, string>;
  onOpen: (channelId: string) => void;
  onCallBack: (call: ConnectCall) => void;
  now: number;
  everyone: boolean;
  needsSql: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [view, setView] = useState<View>("people");
  const [personId, setPersonId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [remotePeople, setRemotePeople] = useState<PersonSummary[] | null>(null);
  const [scoped, setScoped] = useState<{ key: string; calls: ConnectCall[]; more: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const signature = calls.map((call) => `${call.id}:${call.status}:${call.recordingMs ?? 0}:${call.title ?? ""}:${call.notes ?? ""}`).join("|");

  useEffect(() => {
    let cancelled = false;
    void supabase.rpc("chat_call_people_summary").then(({ data, error }) => {
      if (!cancelled) setRemotePeople(!error && Array.isArray(data) ? (data as PersonSummary[]) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [supabase, signature]);

  const people = useMemo(() => {
    const list = remotePeople ?? localSummary(calls, meId, everyone, names, roles);
    return list.map((item) => ({ ...item, name: names[item.userId] ?? item.name ?? (isStudent ? "Global Guidance team" : "Employee"), role: item.role ?? roles[item.userId] ?? null }));
  }, [remotePeople, calls, meId, everyone, names, roles, isStudent]);

  const allNames = useMemo(() => {
    const map = { ...names };
    for (const item of remotePeople ?? []) if (item.name) map[item.userId] ??= item.name;
    return map;
  }, [names, remotePeople]);

  const scopeKey = personId ? `person:${personId}` : view === "meetings" ? "meetings" : null;
  useEffect(() => {
    if (!scopeKey) return;
    let cancelled = false;
    const args = scopeKey === "meetings" ? { call_kind: "meeting", page_size: PAGE } : { person: scopeKey.slice(7), page_size: PAGE };
    void supabase.rpc("chat_call_history_for", args).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !Array.isArray(data)) {
        setScoped(null);
        return;
      }
      const list = parseBootstrap({ calls: data }).calls;
      setScoped((current) => {
        if (current?.key === scopeKey && current.calls.length > PAGE) {
          const fresh = new Set(list.map((call) => call.id));
          return { ...current, calls: [...list, ...current.calls.filter((call) => !fresh.has(call.id))] };
        }
        return { key: scopeKey, calls: list, more: list.length === PAGE };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [scopeKey, supabase, signature]);

  async function loadMoreScoped() {
    if (!scoped || !scopeKey) return;
    setLoadingMore(true);
    const before = scoped.calls[scoped.calls.length - 1]?.createdAt;
    const args = scopeKey === "meetings" ? { call_kind: "meeting", before, page_size: PAGE } : { person: scopeKey.slice(7), before, page_size: PAGE };
    const { data, error } = await supabase.rpc("chat_call_history_for", args);
    setLoadingMore(false);
    if (error || !Array.isArray(data)) return;
    const list = parseBootstrap({ calls: data }).calls;
    setScoped((current) => (current?.key === scopeKey ? { ...current, calls: [...current.calls, ...list], more: list.length === PAGE } : current));
  }

  const remoteScope = scopeKey && scoped?.key === scopeKey ? scoped : null;
  const list = !scopeKey
    ? calls
    : remoteScope?.calls ?? calls.filter((call) => (personId ? took(call, personId) : call.kind === "meeting"));
  const more = scopeKey ? (remoteScope?.more ? () => void loadMoreScoped() : null) : onMore;

  // An admin reviewing one person sees that person's incoming and outgoing calls.
  const viewpoint = personId && everyone ? personId : meId;
  const needle = search.trim().toLowerCase();
  const described = list.map((call) => ({ call, facts: describeCall(call, viewpoint, allNames, now) }));
  const rows = described
    .filter((row) => {
      if (needle && !`${row.facts.person} ${row.facts.from} ${row.facts.to} ${row.call.title ?? ""} ${row.call.notes ?? ""}`.toLowerCase().includes(needle)) return false;
      if (filter === "live") return isLiveCall(row.call);
      if (filter === "recorded") return (row.call.recordingMs ?? 0) > 0;
      if (filter === "incoming") return row.facts.relation === "incoming";
      if (filter === "outgoing") return row.facts.relation === "outgoing";
      if (filter === "missed") return row.facts.missed;
      return true;
    })
    .sort((left, right) => Number(isLiveCall(right.call)) - Number(isLiveCall(left.call)));
  const liveCount = list.filter(isLiveCall).length;
  const filters: Filter[] = ["all", ...(liveCount || filter === "live" ? ["live" as const] : []), "incoming", "outgoing", "missed", ...(recordsReady ? ["recorded" as const] : [])];

  const person = personId ? people.find((item) => item.userId === personId) : undefined;
  const showPeople = view === "people" && !personId;
  const roleOptions = everyone ? ["all", ...["admin", "hr_manager", "staff", "student"].filter((role) => people.some((item) => item.role === role))] : [];
  const shownPeople = people.filter((item) => (roleFilter === "all" || item.role === roleFilter) && (!needle || item.name.toLowerCase().includes(needle)));
  const liveCalls = calls.filter(isLiveCall);

  function go(next: View, nextPerson: string | null = null) {
    setView(next);
    setPersonId(nextPerson);
    setFilter("all");
    setSearch("");
    setOpenId(null);
  }

  const stats = person && everyone
    ? [["Outgoing", person.outgoing], ["Incoming", person.incoming], ["Missed", person.missed], ["Recorded", person.recorded]] as const
    : [
        ["Outgoing", described.filter((row) => row.facts.relation === "outgoing").length],
        ["Incoming", described.filter((row) => row.facts.relation === "incoming").length],
        ["Missed", described.filter((row) => row.facts.missed).length],
        [recordsReady ? "Recorded" : "Total", recordsReady ? list.filter((call) => (call.recordingMs ?? 0) > 0).length : list.length],
      ] as const;

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col">
      <header className="border-b border-[var(--border)] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {personId ? (
              <button type="button" aria-label="Back to people" onClick={() => go("people")} className="rounded-full border border-[var(--border)] p-1.5"><ArrowLeft className="size-4" /></button>
            ) : null}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">Call history</p>
              <h2 className="truncate text-lg font-bold">
                {person ? person.name : view === "meetings" ? (everyone ? "All meetings" : "Your meetings") : view === "all" ? (everyone ? "All calls" : "Your calls") : everyone ? "Calls by person" : "Your calls by person"}
              </h2>
              {person ? <p className="text-xs text-[var(--text-secondary)]">{person.role && everyone ? `${ROLE_LABELS[person.role] ?? person.role} · ` : ""}{person.total} calls · {talkTime(person.talkMs)} talk time</p> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!personId ? (
              <div className="flex gap-1 rounded-full bg-[var(--bg-elevated)] p-1">
                {(["people", ...(isStudent ? [] : ["meetings" as const]), "all"] as View[]).map((item) => (
                  <button key={item} type="button" onClick={() => go(item)} className={`rounded-full px-3 py-1 text-xs font-semibold ${view === item ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)]"}`}>
                    {item === "people" ? "By person" : item === "meetings" ? "Meetings" : "All calls"}
                  </button>
                ))}
              </div>
            ) : null}
            {onNewMeeting ? (
              <button type="button" onClick={onNewMeeting} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white"><Plus className="size-3.5" /> New meeting</button>
            ) : null}
          </div>
        </div>

        {!showPeople ? (
          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {stats.map(([label, value]) => <Stat key={label} label={label} value={value} />)}
          </dl>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {showPeople
              ? roleOptions.length > 2 && roleOptions.map((role) => (
                  <Chip key={role} active={roleFilter === role} onClick={() => setRoleFilter(role)}>{role === "all" ? "Everyone" : ROLE_LABELS[role]}</Chip>
                ))
              : filters.map((item) => (
                  <Chip key={item} active={filter === item} onClick={() => setFilter(item)}>{item === "live" ? `Live · ${liveCount}` : item[0].toUpperCase() + item.slice(1)}</Chip>
                ))}
          </div>
          <label className="relative ml-auto block w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={showPeople ? "Search people" : "Search calls"} aria-label={showPeople ? "Search people" : "Search calls"} className="w-full rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] py-1.5 pl-8 pr-3 text-xs outline-none" />
          </label>
        </div>
        {isAdmin && !recordsReady && !needsSql ? (
          <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">Run supabase/migrations/20261228105000_gg_connect_call_records.sql to turn on call recordings.</p>
        ) : null}
        {needsSql ? (
          <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">Run supabase/migrations/20261219100000_gg_connect_call_history.sql so the admin list includes every staff call.</p>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {showPeople ? (
          <div className="p-4">
            {liveCalls.length ? (
              <button type="button" onClick={() => { go("all"); setFilter("live"); }} className="mb-3 flex w-full items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/10 px-3 py-2 text-left text-sm font-semibold">
                <span className="size-2 animate-pulse rounded-full bg-emerald-500" /> {liveCalls.length} {liveCalls.length === 1 ? "call" : "calls"} in progress
                <ChevronRight className="ml-auto size-4" />
              </button>
            ) : null}
            {shownPeople.length === 0 ? <p className="py-6 text-sm text-[var(--text-muted)]">{people.length ? "Nobody matches this search." : "No calls yet."}</p> : null}
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shownPeople.map((item) => {
                const live = liveCalls.some((call) => took(call, item.userId));
                return (
                  <li key={item.userId}>
                    <button type="button" onClick={() => go("people", item.userId)} className={`flex h-full w-full flex-col gap-3 rounded-2xl border bg-[var(--bg-elevated)] p-3 text-left transition hover:border-[var(--accent)] ${live ? "border-emerald-500/60" : "border-[var(--border)]"}`}>
                      <span className="flex w-full items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-bold text-white">{initials(item.name)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{item.name}{item.userId === meId ? " (You)" : ""}</span>
                          <span className="block truncate text-[11px] text-[var(--text-muted)]">
                            {everyone && item.role ? `${ROLE_LABELS[item.role] ?? item.role} · ` : ""}Last call {new Date(item.lastAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                          </span>
                        </span>
                        {live ? <span aria-label="Call in progress" className="size-2 animate-pulse rounded-full bg-emerald-500" /> : null}
                        <ChevronRight className="size-4 shrink-0 text-[var(--text-muted)]" />
                      </span>
                      <span className="grid w-full grid-cols-3 gap-1.5 text-center">
                        <Mini label="Calls" value={item.total} />
                        <Mini label="Missed" value={item.missed} tone={item.missed ? "text-rose-600" : ""} />
                        <Mini label="Recorded" value={item.recorded} />
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">Talk time {talkTime(item.talkMs)}{item.meetings ? ` · ${item.meetings} ${item.meetings === 1 ? "meeting" : "meetings"}` : ""}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <>
            {rows.length === 0 ? (
              <p className="px-4 py-8 text-sm text-[var(--text-muted)]">{list.length === 0 ? (view === "meetings" ? "No meetings yet." : "No calls yet.") : "Nothing in this filter."}</p>
            ) : null}
            <ul>
              {rows.map(({ call, facts }) => {
                const open = openId === call.id;
                const live = isLiveCall(call);
                const joinedMe = call.participants.some((item) => item.userId === meId && item.joinedAt);
                const canRecord = recordsReady && (isAdmin || joinedMe);
                const meeting = call.kind === "meeting";
                return (
                  <li key={call.id} className={`border-b border-[var(--border)] ${live ? "bg-emerald-500/5" : ""}`}>
                    <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : call.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--bg-elevated)]">
                      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full text-white ${facts.missed ? "bg-rose-600" : live ? "bg-emerald-600" : "bg-[var(--accent)]"}`}>
                        {meeting ? <Users className="size-4" /> : <DirectionIcon direction={facts.direction} missed={facts.missed} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                          <span className="truncate">{call.title ? `${call.title} · ${facts.person}` : facts.person}</span>
                          {live ? <LiveBadge call={call} /> : null}
                        </span>
                        <span className="block truncate text-xs text-[var(--text-secondary)]">
                          {facts.missed ? "Missed" : facts.direction} · {facts.kindLabel} · {facts.date} · {facts.start}
                        </span>
                      </span>
                      {call.recordingMs ? (
                        <span className="hidden items-center gap-1 rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] sm:inline-flex"><Headphones className="size-3" /> {clock(call.recordingMs)}</span>
                      ) : null}
                      <span className={`shrink-0 text-xs font-semibold ${facts.missed ? "text-rose-600" : live ? "text-emerald-700 dark:text-emerald-300" : ""}`}>{facts.minutes}</span>
                      <ChevronDown className={`size-4 shrink-0 text-[var(--text-muted)] transition ${open ? "rotate-180" : ""}`} />
                    </button>
                    {live && !open ? <div className="px-4 pb-3 pl-16"><LiveButtons call={call} meId={meId} actions={liveActions} /></div> : null}
                    {open ? (
                      <div className="px-4 pb-4 sm:pl-16">
                        <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                          <Fact label="Date" value={facts.date} />
                          <Fact label="Start time" value={facts.start} />
                          <Fact label="End time" value={facts.end} />
                          <Fact label="Minutes" value={facts.minutes} />
                        </dl>
                        <p className="mt-2 text-xs text-[var(--text-muted)]">From {facts.from} to {facts.to}</p>
                        {!(meeting && isAdmin) ? (
                          <ul className="mt-2 space-y-1">
                            {call.participants.map((item) => (
                              <li key={item.userId} className="text-xs text-[var(--text-secondary)]">{allNames[item.userId] ?? "Employee"} · {item.state} · {participantSpan(item, call.startedAt)}</li>
                            ))}
                          </ul>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold" onClick={() => onOpen(call.channelId)}>{meeting ? "Open group" : "Open chat"}</button>
                          {meeting && liveActions?.onMeetingChat && (isAdmin || joinedMe) ? (
                            <button type="button" className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold" onClick={() => liveActions.onMeetingChat?.(call)}><MessageSquare className="size-3.5" /> Meeting chat</button>
                          ) : null}
                          {live ? (
                            <LiveButtons call={call} meId={meId} actions={liveActions} />
                          ) : (
                            <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-white" onClick={() => onCallBack(call)}>
                              {call.kind === "video" ? <Video className="size-3.5" /> : <Phone className="size-3.5" />} {meeting ? "Start again" : "Call back"}
                            </button>
                          )}
                        </div>
                        {meeting && isAdmin ? <MeetingDetail call={call} names={allNames} now={now} /> : null}
                        {canRecord ? <CallRecord callId={call.id} names={allNames} isAdmin={isAdmin} finished={!live} onChanged={onChanged} /> : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {more ? (
              <div className="p-4 text-center">
                <button type="button" disabled={loadingMore} onClick={more} className="rounded-full border border-[var(--border)] px-4 py-1.5 text-xs font-semibold disabled:opacity-60">Load older calls</button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`rounded-full px-3 py-1 text-xs font-semibold ${active ? "bg-[var(--accent)] text-white" : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"}`}>{children}</button>
  );
}

function Mini({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  return (
    <span className="rounded-lg bg-[var(--bg-card)] px-1 py-1.5">
      <span className={`block text-sm font-bold tabular-nums ${tone}`}>{value}</span>
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</span>
    </span>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</dt>
      <dd className="text-base font-bold tabular-nums">{value}</dd>
    </div>
  );
}
