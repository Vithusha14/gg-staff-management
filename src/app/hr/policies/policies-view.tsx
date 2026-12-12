"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FileText, Info, Loader2, Printer, Search } from "lucide-react";
import { acknowledgePolicies } from "./actions";
import {
  APPROVALS,
  PACK,
  PACK_DOCUMENTS,
  POLICIES,
  SIGNABLE,
  type Block,
  type PolicyDoc,
} from "./policy-content";

export type TeamAckRow = {
  id: string;
  name: string;
  title: string | null;
  done: number;
  last: string | null;
};

type Tab = "read" | "ack" | "approvals" | "forms";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function flatten(doc: PolicyDoc) {
  const parts: string[] = [doc.code, doc.title, doc.summary, doc.intro ?? ""];
  for (const s of doc.sections) {
    parts.push(s.title);
    for (const b of s.blocks) {
      if (b.type === "p" || b.type === "h3") parts.push(b.text);
      if (b.type === "ul" || b.type === "ol") parts.push(...b.items);
      if (b.type === "table") parts.push(...b.head, ...b.rows.flat());
    }
  }
  return parts.join(" ").replace(/\*\*/g, "").toLowerCase();
}

const SEARCH_INDEX = new Map(POLICIES.map((d) => [d.code, flatten(d)]));

function initials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** Renders **bold** segments. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className="font-semibold text-[var(--text-primary)]">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-[var(--border)]">
      <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="bg-[var(--bg-elevated)]">
            {head.map((h) => (
              <th key={h} className="border-b border-[var(--border)] px-3 py-2.5 font-semibold text-[var(--text-primary)]">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-[var(--border)] last:border-0">
              {row.map((cell, j) => (
                <td key={j} className="h-9 px-3 py-2 align-top text-[var(--text-secondary)]">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "p":
      return (
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          <Inline text={block.text} />
        </p>
      );
    case "h3":
      return <h4 className="mt-5 text-sm font-semibold text-[var(--text-primary)]">{block.text}</h4>;
    case "ul":
      return (
        <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)] marker:text-[var(--text-muted)]">
          {block.items.map((item, i) => (
            <li key={i}>
              <Inline text={item} />
            </li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol className="mt-2.5 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)] marker:font-semibold marker:text-[var(--text-muted)]">
          {block.items.map((item, i) => (
            <li key={i}>
              <Inline text={item} />
            </li>
          ))}
        </ol>
      );
    case "table":
      return <DataTable head={block.head} rows={block.rows} />;
  }
}

function Pill({ tone, children }: { tone: "green" | "amber" | "rose" | "slate"; children: React.ReactNode }) {
  const cls = {
    green: "bg-emerald-500/15 text-emerald-400",
    amber: "bg-amber-500/15 text-amber-400",
    rose: "bg-rose-500/15 text-rose-400",
    slate: "bg-slate-500/15 text-[var(--text-secondary)]",
  }[tone];
  return (
    <span className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold ${cls}`}>
      {children}
    </span>
  );
}

const card = "rounded-xl border border-[var(--border)] bg-[var(--bg-card)]";

/* ------------------------------------------------------------------ */
/* Document reader                                                     */
/* ------------------------------------------------------------------ */

function DocReader({ doc }: { doc: PolicyDoc }) {
  return (
    <article id="policy-doc" className={`${card} p-5 sm:p-7`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-[var(--text-muted)]">
            {doc.code} · {doc.version} · effective {doc.effective} · approved by {doc.approvedBy}
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">{doc.title}</h2>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
        >
          <Printer className="h-3.5 w-3.5" />
          Print
        </button>
      </div>

      {doc.intro ? (
        <p className="mt-4 rounded-lg border border-indigo-400/25 bg-indigo-500/[0.07] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)]">
          {doc.intro}
        </p>
      ) : null}

      {doc.sections.length === 0 ? (
        <div className="mt-6 flex gap-3 rounded-lg border border-[var(--border)] bg-white/[0.03] px-4 py-4 text-sm text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <p>
            The text of {doc.title} hasn&apos;t been published in the portal yet. Once it is added it
            will appear here{doc.signable ? " and staff will be able to acknowledge it" : ""}.
          </p>
        </div>
      ) : (
        doc.sections.map((s) => (
          <section key={s.id} id={`${doc.code}-${s.id}`} className="mt-7 scroll-mt-24">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">{s.title}</h3>
            {s.blocks.map((b, i) => (
              <BlockView key={i} block={b} />
            ))}
          </section>
        ))
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Main view                                                           */
/* ------------------------------------------------------------------ */

export function PoliciesView({
  myAcks,
  team,
  ackError,
}: {
  myAcks: Record<string, string>;
  team: TeamAckRow[];
  ackError: string | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("read");
  const [activeCode, setActiveCode] = useState(POLICIES[0].code);
  const [query, setQuery] = useState("");
  const [acks, setAcks] = useState<Record<string, string>>(myAcks);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const activeDoc = POLICIES.find((d) => d.code === activeCode) ?? POLICIES[0];

  const q = query.trim().toLowerCase();
  const visibleDocs = useMemo(
    () => POLICIES.filter((d) => !q || (SEARCH_INDEX.get(d.code) ?? "").includes(q)),
    [q],
  );

  const myDone = SIGNABLE.filter((d) => acks[d.code]).length;
  const pendingDocs = SIGNABLE.filter((d) => !acks[d.code] && d.sections.length > 0);
  const pendingCount = SIGNABLE.length - myDone;

  function acknowledge(codes: string[]) {
    setNotice(null);
    startTransition(async () => {
      const res = await acknowledgePolicies(codes);
      setNotice({ kind: res.ok ? "success" : "error", text: res.message });
      if (res.ok && res.codes) {
        const now = new Date().toISOString();
        setAcks((prev) => {
          const next = { ...prev };
          for (const c of res.codes ?? []) next[c] = now;
          return next;
        });
        setConfirm(false);
        router.refresh();
      }
    });
  }

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "read", label: "Read the policies" },
    { id: "ack", label: "Acknowledgement", badge: pendingCount > 0 ? pendingCount : undefined },
    { id: "approvals", label: "Who approves what" },
    { id: "forms", label: "Forms" },
  ];

  const teamStats = {
    complete: team.filter((t) => t.done >= SIGNABLE.length).length,
    started: team.filter((t) => t.done > 0 && t.done < SIGNABLE.length).length,
    none: team.filter((t) => t.done === 0).length,
  };

  const forms = POLICIES.filter((d) => d.kind === "form");
  const otherDocs = PACK_DOCUMENTS.filter((r) => r[0].includes("(Excel)"));

  return (
    <div className="space-y-5 text-[var(--text-primary)]">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #policy-doc, #policy-doc * { visibility: visible !important; }
          #policy-doc { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; padding: 0 !important; }
          #policy-doc, #policy-doc * { color: #000 !important; background: transparent !important; border-color: #999 !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
          HR Policies
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          GG HR pack {PACK.version} · effective {PACK.effective} · {PACK.note}
        </p>
      </div>

      {/* Tabs */}
      <div role="tablist" className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "border-sky-400 bg-sky-500 text-white"
                  : "border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              {t.label}
              {t.badge ? (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber-400 px-1 text-[11px] font-bold text-slate-900">
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* READ */}
      {tab === "read" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
            <div className={`${card} p-2`}>
              {visibleDocs.length === 0 ? (
                <p className="px-3 py-4 text-sm text-[var(--text-muted)]">No policies match “{query}”.</p>
              ) : (
                visibleDocs.map((d) => {
                  const active = d.code === activeDoc.code;
                  return (
                    <button
                      key={d.code}
                      type="button"
                      onClick={() => setActiveCode(d.code)}
                      className={`block w-full rounded-lg px-3 py-2.5 text-left transition-colors ${
                        active ? "bg-white/[0.07]" : "hover:bg-[var(--bg-elevated)]"
                      }`}
                    >
                      <span className="block text-sm font-semibold text-[var(--text-primary)]">{d.code}</span>
                      <span className="block text-xs text-[var(--text-muted)]">{d.title}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search the policies"
                aria-label="Search the policies"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
              />
            </div>

            {activeDoc.sections.length > 0 && (
              <nav aria-label="On this page" className={`${card} hidden p-3 lg:block`}>
                <p className="px-2 pb-2 text-xs font-medium text-[var(--text-muted)]">On this page</p>
                <ul className="max-h-72 space-y-0.5 overflow-y-auto pr-1">
                  {activeDoc.sections.map((s) => (
                    <li key={s.id}>
                      <a
                        href={`#${activeDoc.code}-${s.id}`}
                        className="block rounded-md px-2 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:bg-white/[0.05] hover:text-[var(--text-primary)]"
                      >
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </aside>

          <DocReader doc={activeDoc} />
        </div>
      )}

      {/* ACKNOWLEDGEMENT */}
      {tab === "ack" && (
        <div className="space-y-4">
          {ackError ? (
            <p
              role="alert"
              className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Acknowledgements can&apos;t be loaded yet ({ackError}). Run{" "}
                <code className="rounded bg-black/30 px-1">hr-policy-acknowledgements.sql</code> in
                the Supabase SQL editor, then refresh.
              </span>
            </p>
          ) : null}

          <section className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">My acknowledgement</h2>
                <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                  {myDone} of {SIGNABLE.length} policies acknowledged.
                </p>
              </div>
              <div className="h-2 w-40 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${(myDone / SIGNABLE.length) * 100}%` }}
                />
              </div>
            </div>

            <ul className="mt-4 divide-y divide-white/[0.06]">
              {SIGNABLE.map((d) => {
                const at = acks[d.code];
                const available = d.sections.length > 0;
                return (
                  <li key={d.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)]">{d.title}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {d.code} · {d.version}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {at ? (
                        <Pill tone="green">Acknowledged {fmtDate(at)}</Pill>
                      ) : available ? (
                        <Pill tone="amber">Pending</Pill>
                      ) : (
                        <Pill tone="slate">Not published yet</Pill>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCode(d.code);
                          setTab("read");
                        }}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
                      >
                        Read
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {pendingDocs.length > 0 && (
              <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={confirm}
                    onChange={(e) => setConfirm(e.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0 accent-indigo-500"
                  />
                  <span>
                    I confirm I have received and read the policies below and I agree to follow
                    them, including GG&apos;s right to review business communications on GG
                    accounts and devices.
                  </span>
                </label>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!confirm || pending || Boolean(ackError)}
                    onClick={() => acknowledge(pendingDocs.map((d) => d.code))}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    Acknowledge {pendingDocs.length === 1 ? pendingDocs[0].title : `all pending (${pendingDocs.length})`}
                  </button>
                </div>
              </div>
            )}

            {notice ? (
              <p
                role={notice.kind === "success" ? "status" : "alert"}
                className={`mt-3 rounded-lg border px-3 py-2.5 text-sm ${
                  notice.kind === "success"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                }`}
              >
                {notice.text}
              </p>
            ) : null}
          </section>

          <section className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Team status</h2>
              <div className="flex flex-wrap gap-2">
                <Pill tone="green">{teamStats.complete} complete</Pill>
                <Pill tone="amber">{teamStats.started} in progress</Pill>
                <Pill tone="rose">{teamStats.none} not started</Pill>
              </div>
            </div>

            {team.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-muted)]">No active staff found.</p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-lg border border-[var(--border)]">
                <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="bg-[var(--bg-elevated)] text-[13px]">
                      <th className="border-b border-[var(--border)] px-3 py-2.5 font-semibold text-[var(--text-primary)]">Staff member</th>
                      <th className="border-b border-[var(--border)] px-3 py-2.5 font-semibold text-[var(--text-primary)]">Progress</th>
                      <th className="border-b border-[var(--border)] px-3 py-2.5 font-semibold text-[var(--text-primary)]">Last acknowledged</th>
                      <th className="border-b border-[var(--border)] px-3 py-2.5 font-semibold text-[var(--text-primary)]">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {team.map((t) => {
                      const complete = t.done >= SIGNABLE.length;
                      return (
                        <tr key={t.id} className="border-b border-[var(--border)] last:border-0">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-500/20 text-[11px] font-semibold text-indigo-300">
                                {initials(t.name)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-medium text-[var(--text-primary)]">{t.name}</p>
                                {t.title ? <p className="truncate text-xs text-[var(--text-muted)]">{t.title}</p> : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                                <div
                                  className={`h-full rounded-full ${complete ? "bg-emerald-500" : "bg-amber-400"}`}
                                  style={{ width: `${(t.done / SIGNABLE.length) * 100}%` }}
                                />
                              </div>
                              <span className="text-xs text-[var(--text-secondary)]">
                                {t.done}/{SIGNABLE.length}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-[var(--text-muted)]">
                            {t.last ? fmtDate(t.last) : "-"}
                          </td>
                          <td className="px-3 py-2.5">
                            {complete ? (
                              <Pill tone="green">Complete</Pill>
                            ) : t.done === 0 ? (
                              <Pill tone="rose">Not started</Pill>
                            ) : (
                              <Pill tone="amber">{SIGNABLE.length - t.done} pending</Pill>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* WHO APPROVES WHAT */}
      {tab === "approvals" && (
        <section className={`${card} p-5 sm:p-6`}>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Who approves what</h2>
          <p className="mt-2 rounded-lg border border-indigo-400/25 bg-indigo-500/[0.07] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)]">
            {APPROVALS.principle}
          </p>
          <DataTable head={APPROVALS.head} rows={APPROVALS.rows} />
          <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-[var(--text-secondary)] marker:text-[var(--text-muted)]">
            {APPROVALS.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-[var(--text-muted)]">Source: Staff Handbook, section 2.</p>
        </section>
      )}

      {/* FORMS */}
      {tab === "forms" && (
        <div className="space-y-4">
          <section className={`${card} p-5 sm:p-6`}>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Forms</h2>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {forms.map((f) => (
                <div key={f.code} className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                  <div className="flex items-start gap-3">
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-400">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{f.title}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {f.code} · {f.summary}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href="/hr/leave"
                      className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-600"
                    >
                      Apply for leave
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCode(f.code);
                        setTab("read");
                      }}
                      className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      View form
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className={`${card} p-5 sm:p-6`}>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Other pack documents</h2>
            <DataTable head={["Document", "What it covers", "Signed by staff?"]} rows={otherDocs} />
          </section>
        </div>
      )}
    </div>
  );
}