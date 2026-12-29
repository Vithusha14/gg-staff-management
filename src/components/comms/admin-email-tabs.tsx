"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, Eye, Mail, Search, Users } from "lucide-react";
import { ReadOnlyMailbox } from "@/components/comms/email-panel";
import type { StaffMailDirectory, StaffMailMember } from "@/lib/email/types";

const card = "rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]";

export function AdminEmailTabs({ directory, configured, domain, initialTab, children }: { directory: StaffMailDirectory; configured: boolean; domain: string; initialTab: "mine" | "staff"; children: ReactNode }) {
  const [tab, setTab] = useState(initialTab);
  const connected = directory.members.filter((member) => member.mailbox?.status === "connected").length;
  const tabs = [
    { id: "mine" as const, label: "My mailbox", icon: Mail },
    { id: "staff" as const, label: "Staff mailboxes", icon: Users },
  ];
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Email views" className="inline-flex max-w-full gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-1">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${tab === item.id ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"}`}
          >
            <item.icon className="size-4" /> {item.label}
            {item.id === "staff" ? <span className={`rounded-full px-1.5 text-[11px] ${tab === item.id ? "bg-white/20" : "bg-[var(--bg-elevated)]"}`}>{connected}</span> : null}
          </button>
        ))}
      </div>
      {tab === "mine" ? children : <StaffMailboxes directory={directory} configured={configured} domain={domain} />}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("");
  return <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/12 text-sm font-bold uppercase text-[var(--accent)]">{initials}</span>;
}

function StaffMailboxes({ directory, configured, domain }: { directory: StaffMailDirectory; configured: boolean; domain: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const open = directory.members.find((member) => member.mailbox?.id === openId && member.mailbox?.status === "connected");

  if (open?.mailbox) {
    return (
      <div className="space-y-3">
        <div className={`${card} flex flex-wrap items-center gap-3 px-4 py-3`}>
          <button type="button" aria-label="Back to staff" title="Back to staff" onClick={() => setOpenId(null)} className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"><ArrowLeft className="size-4" /></button>
          <Avatar name={open.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[var(--text-primary)]">{open.name} <span className="font-medium text-[var(--text-muted)]">· {open.roleLabel}</span></p>
            <p className="truncate text-xs text-[var(--text-secondary)]">{open.mailbox.email}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--accent)]"><Eye className="size-3.5" /> View only</span>
        </div>
        <ReadOnlyMailbox key={open.mailbox.id} id={open.mailbox.id} email={open.mailbox.email} name={open.name} />
      </div>
    );
  }

  if (!configured || directory.failed) {
    return <p role="status" className={`${card} px-6 py-12 text-center text-sm text-[var(--text-secondary)]`}>{directory.failed ? "Staff mailboxes could not be loaded. Refresh and try again." : "Company email is not set up yet."}</p>;
  }

  const term = search.trim().toLowerCase();
  const shown = directory.members.filter((member) => !term || [member.name, member.roleLabel, member.mailbox?.email ?? ""].some((value) => value.toLowerCase().includes(term)));
  const withMailbox = shown.filter((member) => member.mailbox);
  const without = shown.filter((member) => !member.mailbox);

  return (
    <section className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-[var(--text-secondary)]">
          View connected company @{domain} mailboxes. Gmail accounts stay private, and staff are told that admins can view their company mailbox.
        </p>
        <label className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-[var(--text-muted)]" />
          <input aria-label="Search staff" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search staff" className="h-9 w-full rounded-lg bg-[var(--bg-elevated)] pl-8 pr-2 text-sm text-[var(--text-primary)] outline-none" />
        </label>
      </div>

      {withMailbox.length ? (
        <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-2 xl:grid-cols-3">
          {withMailbox.map((member) => <li key={member.mailbox!.id}><MemberCard member={member} onOpen={() => setOpenId(member.mailbox!.id)} /></li>)}
        </ul>
      ) : (
        <div className="mt-4 rounded-xl bg-[var(--bg-elevated)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
          {term ? "No connected mailboxes match your search." : `No staff have connected their @${domain} email yet. Their mailboxes appear here once they connect them from their Email page.`}
        </div>
      )}

      {without.length ? (
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Not connected yet · {without.length}</h3>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {without.map((member) => (
              <li key={member.userId} title={member.roleLabel} className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">{member.name}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function MemberCard({ member, onOpen }: { member: StaffMailMember; onOpen: () => void }) {
  const mailbox = member.mailbox!;
  const ready = mailbox.status === "connected";
  return (
    <button type="button" disabled={!ready} onClick={onOpen} className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] p-3 text-left enabled:hover:border-[var(--accent)] enabled:hover:bg-[var(--bg-elevated)] disabled:cursor-default">
      <Avatar name={member.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">{member.name}</span>
        <span className="block truncate text-xs text-[var(--text-secondary)]">{mailbox.email}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <span className={`size-1.5 shrink-0 rounded-full ${ready ? "bg-emerald-500" : "bg-amber-500"}`} />
          <span className="truncate">{ready ? member.roleLabel : "Staff needs to reconnect"}</span>
        </span>
      </span>
      {ready ? <ChevronRight className="size-4 shrink-0 text-[var(--text-muted)]" /> : null}
    </button>
  );
}
