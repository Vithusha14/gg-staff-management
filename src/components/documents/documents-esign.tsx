"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileCheck2, FileSignature, GraduationCap } from "lucide-react";
import {
  createAgreementAction,
  logInterviewAction,
  updateChecklistItemStatusAction,
  upsertDocumentChecklistAction,
} from "@/app/comms-actions";

export type DocLeadOption = { id: string; name: string; country?: string | null };

export type ChecklistRow = {
  id: string;
  lead_id: string;
  lead_name: string;
  country: string | null;
  counsellor: string | null;
  status: string;
  items: Array<{ id: string; title: string; status: string }>;
};

export type AgreementRow = {
  id: string;
  title: string;
  status: string;
  signer_name: string | null;
  lead_name: string | null;
  created_at: string;
};

export type InterviewRow = {
  id: string;
  kind: string;
  lead_name: string | null;
  scheduled_at: string | null;
  outcome: string | null;
  notes: string | null;
};

type Tab = "checklists" | "agreements" | "interviews";

export function DocumentsEsign({
  leads,
  checklists,
  agreements,
  interviews,
  setupNeeded,
}: {
  leads: DocLeadOption[];
  checklists: ChecklistRow[];
  agreements: AgreementRow[];
  interviews: InterviewRow[];
  setupNeeded?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("checklists");
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const [leadId, setLeadId] = useState(leads[0]?.id ?? "");
  const [country, setCountry] = useState("");
  const [itemsText, setItemsText] = useState(
    "Passport\nAcademic transcripts and certificates\nBank statement / proof of funds",
  );

  const [agreeTitle, setAgreeTitle] = useState("Student service agreement");
  const [signerName, setSignerName] = useState("");
  const [signerEmail, setSignerEmail] = useState("");

  const [interviewKind, setInterviewKind] = useState<"advisor" | "mock">("mock");
  const [interviewLead, setInterviewLead] = useState("");
  const [interviewAt, setInterviewAt] = useState("");
  const [interviewNotes, setInterviewNotes] = useState("");

  const filtered = useMemo(() => {
    return checklists.filter((c) => {
      if (onlyIncomplete && c.status === "complete") return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return [c.lead_name, c.country, c.counsellor].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [checklists, onlyIncomplete, query]);

  const openStudents = checklists.length;
  const complete = checklists.filter((c) => c.status === "complete").length;
  const collecting = checklists.filter((c) => c.status !== "complete").length;

  function run(fn: () => Promise<{ ok: boolean; message: string }>) {
    setNotice(null);
    start(async () => {
      const res = await fn();
      setNotice(res.message);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Documents &amp; E-sign</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Collect and check student documents, get agreements signed, and prepare students for interviews.
        </p>
      </header>

      {setupNeeded ? (
        <p className="rounded-xl border border-amber-300 bg-amber-100 px-3 py-2 text-sm font-medium text-amber-950">
          Documents tables are missing. Apply the Communications &amp; Documents SQL setup, then refresh.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["checklists", "Document checklists", FileCheck2],
            ["agreements", "Agreements & e-sign", FileSignature],
            ["interviews", "Advisor & mock interviews", GraduationCap],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${
              tab === id
                ? "border-sky-500 bg-sky-500 text-white"
                : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-sky-400"
            }`}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {[
          ["Open students", openStudents],
          ["Documents complete", complete],
          ["Still collecting", collecting],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-2xl font-semibold text-[var(--text-primary)]">{value}</p>
            <p className="text-xs text-[var(--text-muted)]">{label}</p>
          </div>
        ))}
      </div>

      {notice ? <p className="text-xs text-[var(--text-secondary)]">{notice}</p> : null}

      {tab === "checklists" ? (
        <div className="space-y-4">
          <form
            className="grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 lg:grid-cols-[1fr_10rem_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              const items = itemsText
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean);
              if (!leadId || !items.length) {
                setNotice("Select a student and add at least one document item.");
                return;
              }
              run(() =>
                upsertDocumentChecklistAction({
                  leadId,
                  country: country || undefined,
                  items,
                }),
              );
            }}
          >
            <select
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
            >
              <option value="">Select student / lead</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <input
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              placeholder="Country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            />
            <textarea
              className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm lg:min-h-[2.5rem]"
              placeholder="One document per line"
              value={itemsText}
              onChange={(e) => setItemsText(e.target.value)}
            />
            <button type="submit" disabled={pending} className="h-10 rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white hover:bg-sky-600">
              Save checklist
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-3">
            <input
              className="h-10 min-w-[16rem] flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm"
              placeholder="Search student, country or counsellor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input type="checkbox" checked={onlyIncomplete} onChange={(e) => setOnlyIncomplete(e.target.checked)} />
              Only incomplete
            </label>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
            <div className="grid grid-cols-[1.2fr_0.8fr_0.8fr_0.8fr_1.4fr] gap-2 border-b border-[var(--border)] px-4 py-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <span>Student</span>
              <span>Country</span>
              <span>Counsellor</span>
              <span>Progress</span>
              <span>Still needed</span>
            </div>
            {filtered.length === 0 ? (
              <p className="px-4 py-8 text-sm text-[var(--text-muted)]">No checklists yet. Save one above.</p>
            ) : (
              filtered.map((row) => {
                const done = row.items.filter((i) => i.status === "received" || i.status === "verified" || i.status === "waived").length;
                const total = row.items.length || 1;
                const pct = Math.round((done / total) * 100);
                const needed = row.items.filter((i) => i.status === "needed");
                return (
                  <div key={row.id} className="grid grid-cols-[1.2fr_0.8fr_0.8fr_0.8fr_1.4fr] gap-2 border-b border-[var(--border)] px-4 py-3 text-sm">
                    <span className="font-medium text-[var(--text-primary)]">{row.lead_name}</span>
                    <span className="text-[var(--text-secondary)]">{row.country || "-"}</span>
                    <span className="text-[var(--text-secondary)]">{row.counsellor || "-"}</span>
                    <div>
                      <div className="mb-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <div className="h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {pct}% ({done}/{total})
                      </p>
                    </div>
                    <div className="space-y-1">
                      {needed.length === 0 ? (
                        <p className="text-xs font-semibold text-emerald-700">All received</p>
                      ) : (
                        needed.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className="block rounded-md border border-amber-300 bg-amber-100 px-2 py-1 text-left text-xs font-semibold text-amber-950 hover:bg-amber-200"
                            disabled={pending}
                            onClick={() =>
                              run(() => updateChecklistItemStatusAction(item.id, "received"))
                            }
                          >
                            {item.title} · mark received
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {tab === "agreements" ? (
        <div className="space-y-4">
          <form
            className="grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() =>
                createAgreementAction({
                  leadId: leadId || undefined,
                  title: agreeTitle,
                  signerName,
                  signerEmail,
                }),
              );
            }}
          >
            <input
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm sm:col-span-2"
              value={agreeTitle}
              onChange={(e) => setAgreeTitle(e.target.value)}
              placeholder="Agreement title"
              required
            />
            <input
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Signer name"
            />
            <input
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              value={signerEmail}
              onChange={(e) => setSignerEmail(e.target.value)}
              placeholder="Signer email / phone for e-sign"
            />
            <button type="submit" disabled={pending} className="h-10 rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white hover:bg-sky-600 sm:col-span-2">
              Create agreement (saved)
            </button>
          </form>
          <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
            {agreements.length === 0 ? (
              <li className="px-4 py-8 text-sm text-[var(--text-muted)]">No agreements yet.</li>
            ) : (
              agreements.map((a) => (
                <li key={a.id} className="px-4 py-3 text-sm">
                  <p className="font-medium text-[var(--text-primary)]">{a.title}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {a.status} · {a.signer_name || "No signer"} · {a.lead_name || "No lead"}
                  </p>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}

      {tab === "interviews" ? (
        <div className="space-y-4">
          <form
            className="grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() =>
                logInterviewAction({
                  leadId: interviewLead || undefined,
                  kind: interviewKind,
                  scheduledAt: interviewAt || undefined,
                  notes: interviewNotes,
                }),
              );
            }}
          >
            <select
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              value={interviewKind}
              onChange={(e) => setInterviewKind(e.target.value as "advisor" | "mock")}
            >
              <option value="mock">Mock interview</option>
              <option value="advisor">Advisor session</option>
            </select>
            <select
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              value={interviewLead}
              onChange={(e) => setInterviewLead(e.target.value)}
            >
              <option value="">Optional student</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <input
              type="datetime-local"
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              value={interviewAt}
              onFocus={() => {
                if (interviewAt) return;
                const parts = new Intl.DateTimeFormat("en-CA", {
                  timeZone: "Asia/Colombo",
                  year: "numeric",
                  month: "2-digit",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                }).formatToParts(new Date());
                const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
                setInterviewAt(
                  `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`,
                );
              }}
              onChange={(e) => setInterviewAt(e.target.value)}
            />
            <input
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm"
              placeholder="Notes / outcome"
              value={interviewNotes}
              onChange={(e) => setInterviewNotes(e.target.value)}
            />
            <button type="submit" disabled={pending} className="h-10 rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white hover:bg-sky-600 sm:col-span-2">
              Log interview
            </button>
          </form>
          <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
            {interviews.length === 0 ? (
              <li className="px-4 py-8 text-sm text-[var(--text-muted)]">No interview sessions logged.</li>
            ) : (
              interviews.map((i) => (
                <li key={i.id} className="px-4 py-3 text-sm">
                  <p className="font-medium capitalize text-[var(--text-primary)]">
                    {i.kind} · {i.lead_name || "General"}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {i.scheduled_at ? new Date(i.scheduled_at).toLocaleString("en-LK") : "Unscheduled"}
                    {i.notes ? ` · ${i.notes}` : ""}
                  </p>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
