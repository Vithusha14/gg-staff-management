"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  GraduationCap,
} from "lucide-react";
import {
  createAgreementAction,
  logInterviewAction,
  updateChecklistItemStatusAction,
  upsertDocumentChecklistAction,
} from "@/app/comms-actions";
import {
  reviewLeadAttachmentAction,
  type LeadAttachment,
} from "@/app/lead-attachment-actions";

export type DocLeadOption = { id: string; name: string; country?: string | null };

export type ChecklistRow = {
  id: string;
  lead_id: string;
  lead_name: string;
  country: string | null;
  counsellor: string | null;
  status: string;
  items: Array<{
    id: string;
    title: string;
    status: string;
    staff_viewed_at?: string | null;
    staff_verified_at?: string | null;
  }>;
  uploads: LeadAttachment[];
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

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
      {children}
    </span>
  );
}

function fieldClass() {
  return "h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500";
}

function fmt(iso: string | null | undefined) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("en-LK", {
      timeZone: "Asia/Colombo",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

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
  const [expanded, setExpanded] = useState<string | null>(null);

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
      return [c.lead_name, c.country, c.counsellor]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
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
    <div className="space-y-5">
      <header className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Documents &amp; E-sign
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
          Collect and check student documents, get agreements signed, and prepare students for
          interviews.
        </p>
      </header>

      {setupNeeded ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-900 dark:text-amber-100">
          Documents tables are missing. Apply the Communications &amp; Documents SQL setup, then
          refresh.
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
            className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
              tab === id
                ? "border-sky-500 bg-sky-600 text-white shadow-sm"
                : "border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-sky-400"
            }`}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Open students", openStudents],
          ["Documents complete", complete],
          ["Still collecting", collecting],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-4 shadow-sm"
          >
            <p className="text-2xl font-bold text-[var(--text-primary)]">{value}</p>
            <p className="mt-1 text-xs font-medium text-[var(--text-muted)]">{label}</p>
          </div>
        ))}
      </div>

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200"
        >
          {notice}
        </p>
      ) : null}

      {tab === "checklists" ? (
        <div className="space-y-5">
          <form
            className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm"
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
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Edit checklist</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Assign required documents for a student. One item per line.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <FieldLabel>Student / lead</FieldLabel>
                <select
                  className={fieldClass()}
                  value={leadId}
                  onChange={(e) => {
                    setLeadId(e.target.value);
                    const lead = leads.find((l) => l.id === e.target.value);
                    if (lead?.country) setCountry(lead.country);
                  }}
                >
                  <option value="">Select student / lead</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <FieldLabel>Country</FieldLabel>
                <input
                  className={fieldClass()}
                  placeholder="e.g. United Kingdom"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </label>
            </div>
            <label className="block">
              <FieldLabel>Required documents (one per line)</FieldLabel>
              <textarea
                className="min-h-28 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-sky-500"
                placeholder="Passport&#10;Academic transcripts&#10;Bank statement"
                value={itemsText}
                onChange={(e) => setItemsText(e.target.value)}
              />
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pending}
                className="inline-flex h-11 items-center rounded-xl bg-sky-600 px-5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
              >
                Save checklist
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-center gap-3">
            <input
              className={`${fieldClass()} min-w-[16rem] flex-1`}
              placeholder="Search student, country or counsellor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-xs font-semibold text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={onlyIncomplete}
                onChange={(e) => setOnlyIncomplete(e.target.checked)}
              />
              Only incomplete
            </label>
          </div>

          <div className="space-y-3">
            {filtered.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                No checklists yet. Save one above.
              </p>
            ) : (
              filtered.map((row) => {
                const done = row.items.filter((i) =>
                  ["received", "verified", "waived"].includes(i.status),
                ).length;
                const total = row.items.length || 1;
                const pct = Math.round((done / total) * 100);
                const isOpen = expanded === row.id;
                return (
                  <article
                    key={row.id}
                    className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm"
                  >
                    <button
                      type="button"
                      className="flex w-full flex-wrap items-center gap-3 px-4 py-3.5 text-left hover:bg-[var(--bg-elevated)]/50"
                      onClick={() => setExpanded(isOpen ? null : row.id)}
                    >
                      {isOpen ? (
                        <ChevronDown className="size-4 shrink-0 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronRight className="size-4 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[var(--text-primary)]">{row.lead_name}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {row.country || "—"} · {row.counsellor || "—"}
                        </p>
                      </div>
                      <div className="w-36">
                        <div className="mb-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                          <div
                            className="h-full rounded-full bg-sky-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {pct}% ({done}/{total})
                        </p>
                      </div>
                      <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                        {row.uploads.length} upload{row.uploads.length === 1 ? "" : "s"}
                      </span>
                    </button>

                    {isOpen ? (
                      <div className="space-y-4 border-t border-[var(--border)] bg-[var(--bg-elevated)]/30 px-4 py-4">
                        <section className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                            Checklist items
                          </h3>
                          <ul className="space-y-2">
                            {row.items.map((item) => (
                              <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2.5"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                                    {item.title}
                                  </p>
                                  <p className="text-[11px] capitalize text-[var(--text-muted)]">
                                    Status: {item.status}
                                    {item.staff_verified_at
                                      ? ` · Verified ${fmt(item.staff_verified_at)}`
                                      : item.staff_viewed_at
                                        ? ` · Viewed ${fmt(item.staff_viewed_at)}`
                                        : ""}
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {item.status === "needed" ? (
                                    <button
                                      type="button"
                                      disabled={pending}
                                      onClick={() =>
                                        run(() =>
                                          updateChecklistItemStatusAction(item.id, "received"),
                                        )
                                      }
                                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/10 dark:text-amber-200"
                                    >
                                      <Check className="size-3.5" />
                                      Mark received
                                    </button>
                                  ) : null}
                                  {item.status !== "verified" && item.status !== "waived" ? (
                                    <button
                                      type="button"
                                      disabled={pending}
                                      onClick={() =>
                                        run(() =>
                                          updateChecklistItemStatusAction(item.id, "verified"),
                                        )
                                      }
                                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
                                    >
                                      <CheckCircle2 className="size-3.5" />
                                      Verify
                                    </button>
                                  ) : (
                                    <span className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                      <CheckCircle2 className="size-3.5" />
                                      Verified
                                    </span>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </section>

                        <section className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                            Student uploads
                          </h3>
                          {!row.uploads.length ? (
                            <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-6 text-center text-sm text-[var(--text-muted)]">
                              No files uploaded by the student yet.
                            </p>
                          ) : (
                            <ul className="space-y-2">
                              {row.uploads.map((file) => (
                                <li
                                  key={file.id}
                                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2.5"
                                >
                                  <div className="min-w-0">
                                    <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                                      <FileText className="size-3.5 shrink-0 text-sky-600" />
                                      {file.title || file.file_name}
                                    </p>
                                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                                      {file.file_name} · {fmt(file.created_at)}
                                    </p>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                      {file.staff_verified_at ? (
                                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                          Verified {fmt(file.staff_verified_at)}
                                        </span>
                                      ) : file.staff_viewed_at ? (
                                        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                          Viewed {fmt(file.staff_viewed_at)}
                                        </span>
                                      ) : (
                                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                                          Awaiting review
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {file.download_url ? (
                                      <a
                                        href={file.download_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={() => {
                                          if (!file.staff_viewed_at) {
                                            run(() =>
                                              reviewLeadAttachmentAction({
                                                attachmentId: file.id,
                                                action: "viewed",
                                              }),
                                            );
                                          }
                                        }}
                                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs font-semibold text-sky-700 hover:bg-sky-500/10 dark:text-sky-300"
                                      >
                                        <Eye className="size-3.5" />
                                        View
                                      </a>
                                    ) : null}
                                    {!file.staff_verified_at ? (
                                      <button
                                        type="button"
                                        disabled={pending}
                                        onClick={() =>
                                          run(() =>
                                            reviewLeadAttachmentAction({
                                              attachmentId: file.id,
                                              action: "verified",
                                            }),
                                          )
                                        }
                                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                                      >
                                        <CheckCircle2 className="size-3.5" />
                                        Tick / verify
                                      </button>
                                    ) : (
                                      <span className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                        <CheckCircle2 className="size-3.5" />
                                        Ticked
                                      </span>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </section>
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {tab === "agreements" ? (
        <div className="space-y-5">
          <form
            className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm"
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
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Create agreement</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Save an e-sign ready agreement record for a student.
              </p>
            </div>
            <label className="block">
              <FieldLabel>Agreement title</FieldLabel>
              <input
                className={fieldClass()}
                value={agreeTitle}
                onChange={(e) => setAgreeTitle(e.target.value)}
                required
              />
            </label>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <FieldLabel>Signer name</FieldLabel>
                <input
                  className={fieldClass()}
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="Full name"
                />
              </label>
              <label className="block">
                <FieldLabel>Signer email / phone</FieldLabel>
                <input
                  className={fieldClass()}
                  value={signerEmail}
                  onChange={(e) => setSignerEmail(e.target.value)}
                  placeholder="For e-sign delivery"
                />
              </label>
            </div>
            <label className="block">
              <FieldLabel>Link to student (optional)</FieldLabel>
              <select
                className={fieldClass()}
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
              >
                <option value="">No linked lead</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pending}
                className="inline-flex h-11 items-center rounded-xl bg-sky-600 px-5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
              >
                Create agreement
              </button>
            </div>
          </form>
          <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
            {agreements.length === 0 ? (
              <li className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                No agreements yet.
              </li>
            ) : (
              agreements.map((a) => (
                <li key={a.id} className="px-4 py-3.5">
                  <p className="font-semibold text-[var(--text-primary)]">{a.title}</p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    <span className="capitalize">{a.status}</span>
                    {" · "}
                    {a.signer_name || "No signer"}
                    {" · "}
                    {a.lead_name || "No lead"}
                    {" · "}
                    {fmt(a.created_at)}
                  </p>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}

      {tab === "interviews" ? (
        <div className="space-y-5">
          <form
            className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm"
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
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Log interview</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Record advisor sessions and mock interviews.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <FieldLabel>Session type</FieldLabel>
                <select
                  className={fieldClass()}
                  value={interviewKind}
                  onChange={(e) => setInterviewKind(e.target.value as "advisor" | "mock")}
                >
                  <option value="mock">Mock interview</option>
                  <option value="advisor">Advisor session</option>
                </select>
              </label>
              <label className="block">
                <FieldLabel>Student (optional)</FieldLabel>
                <select
                  className={fieldClass()}
                  value={interviewLead}
                  onChange={(e) => setInterviewLead(e.target.value)}
                >
                  <option value="">General / unassigned</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <FieldLabel>Date &amp; time</FieldLabel>
                <input
                  type="datetime-local"
                  className={fieldClass()}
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
                    const get = (type: string) =>
                      parts.find((p) => p.type === type)?.value ?? "00";
                    setInterviewAt(
                      `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`,
                    );
                  }}
                  onChange={(e) => setInterviewAt(e.target.value)}
                />
              </label>
              <label className="block">
                <FieldLabel>Notes / outcome</FieldLabel>
                <input
                  className={fieldClass()}
                  placeholder="Brief notes"
                  value={interviewNotes}
                  onChange={(e) => setInterviewNotes(e.target.value)}
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pending}
                className="inline-flex h-11 items-center rounded-xl bg-sky-600 px-5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
              >
                Log interview
              </button>
            </div>
          </form>
          <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
            {interviews.length === 0 ? (
              <li className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                No interview sessions logged.
              </li>
            ) : (
              interviews.map((i) => (
                <li key={i.id} className="px-4 py-3.5">
                  <p className="font-semibold capitalize text-[var(--text-primary)]">
                    {i.kind} · {i.lead_name || "General"}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {i.scheduled_at ? fmt(i.scheduled_at) : "Unscheduled"}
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
