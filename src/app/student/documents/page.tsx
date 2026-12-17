import type { Metadata } from "next";
import {
  CheckCircle2,
  CircleDashed,
  Clock3,
  CreditCard,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
} from "lucide-react";

import { LeadAttachmentPanel } from "@/components/leads/lead-attachment-panel";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { getLinkedStudentLead } from "@/lib/student/server";

export const instant = false;

export const metadata: Metadata = {
  title: "My Documents | Global Guidance",
};

function fmt(iso: string) {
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

function statusMeta(status: string) {
  if (status === "verified") {
    return {
      label: "Verified",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
      Icon: CheckCircle2,
    };
  }
  if (status === "received") {
    return {
      label: "Received",
      className: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
      Icon: Eye,
    };
  }
  if (status === "waived") {
    return {
      label: "Waived",
      className: "bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
      Icon: CircleDashed,
    };
  }
  return {
    label: "Needed",
    className: "bg-amber-500/15 text-amber-800 dark:text-amber-200",
    Icon: Clock3,
  };
}

export default async function StudentDocumentsPage() {
  const profile = await requireRole("student");
  const lead = await getLinkedStudentLead(profile.id);
  const supabase = await createClient();

  let checklistItems: Array<{
    id: string;
    title: string;
    status: string;
    staff_viewed_at: string | null;
    staff_verified_at: string | null;
  }> = [];
  let reviewSummary: Array<{
    id: string;
    title: string;
    file_name: string;
    staff_viewed_at: string | null;
    staff_verified_at: string | null;
    created_at: string;
  }> = [];

  if (lead) {
    const { data: checklist } = await supabase
      .from("document_checklists")
      .select("id")
      .eq("lead_id", lead.id)
      .maybeSingle();

    if (checklist?.id) {
      const { data: items } = await supabase
        .from("document_checklist_items")
        .select("id, title, status, staff_viewed_at, staff_verified_at")
        .eq("checklist_id", checklist.id)
        .order("sort_order");
      checklistItems = ((items ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        title: String(row.title),
        status: String(row.status),
        staff_viewed_at: row.staff_viewed_at == null ? null : String(row.staff_viewed_at),
        staff_verified_at:
          row.staff_verified_at == null ? null : String(row.staff_verified_at),
      }));
    }

    const attachPrimary = await supabase
      .from("lead_attachments")
      .select("id, title, file_name, created_at, staff_viewed_at, staff_verified_at")
      .eq("lead_id", lead.id)
      .eq("category", "documents")
      .order("created_at", { ascending: false });

    let attachRows = (attachPrimary.data ?? []) as Record<string, unknown>[];
    if (attachPrimary.error && /staff_viewed|column/i.test(attachPrimary.error.message)) {
      const legacy = await supabase
        .from("lead_attachments")
        .select("id, title, file_name, created_at")
        .eq("lead_id", lead.id)
        .eq("category", "documents")
        .order("created_at", { ascending: false });
      attachRows = (legacy.data ?? []) as Record<string, unknown>[];
    }

    reviewSummary = attachRows.map((row) => ({
      id: String(row.id),
      title: String(row.title ?? row.file_name ?? "Document"),
      file_name: String(row.file_name ?? ""),
      created_at: String(row.created_at),
      staff_viewed_at: row.staff_viewed_at == null ? null : String(row.staff_viewed_at),
      staff_verified_at:
        row.staff_verified_at == null ? null : String(row.staff_verified_at),
    }));
  }

  const doneCount = checklistItems.filter((i) =>
    ["received", "verified", "waived"].includes(i.status),
  ).length;
  const verifiedUploads = reviewSummary.filter((r) => r.staff_verified_at).length;
  const viewedUploads = reviewSummary.filter(
    (r) => r.staff_viewed_at && !r.staff_verified_at,
  ).length;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
        <div className="border-b border-[var(--border)] bg-gradient-to-br from-sky-600/15 via-transparent to-transparent px-6 py-6 sm:px-8 sm:py-7">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700 dark:text-sky-400">
            Student portal
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            My Documents
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
            Upload the files your counsellor needs. Review status updates here as soon as staff
            view or verify your documents.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <FileCheck2 className="size-3.5 text-sky-600" aria-hidden />
              Checklist {doneCount}/{checklistItems.length || 0}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <FolderOpen className="size-3.5 text-sky-600" aria-hidden />
              {reviewSummary.length} uploaded
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden />
              {verifiedUploads} verified · {viewedUploads} viewed
            </span>
          </div>
        </div>
      </header>

      {!lead ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-5 py-10 text-center text-sm text-[var(--text-muted)]">
          No linked student record yet. Once your account is linked to a lead, document uploads
          appear here.
        </p>
      ) : (
        <>
          {checklistItems.length ? (
            <section className="rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] p-6 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex size-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      <FileCheck2 className="size-4" aria-hidden />
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-[var(--text-primary)]">
                        Required checklist
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Documents your counsellor has asked you to provide
                      </p>
                    </div>
                  </div>
                </div>
                <p className="rounded-full bg-[var(--bg-elevated)] px-3 py-1 text-xs font-bold text-[var(--text-secondary)]">
                  {doneCount} of {checklistItems.length} ready
                </p>
              </div>

              <ul className="mt-6 space-y-3">
                {checklistItems.map((item, index) => {
                  const meta = statusMeta(item.status);
                  const Icon = meta.Icon;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)]/70 px-4 py-3.5"
                    >
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-card)] text-xs font-bold text-[var(--text-muted)]">
                        {index + 1}
                      </span>
                      <p className="min-w-0 flex-1 text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${meta.className}`}
                      >
                        <Icon className="size-3.5" aria-hidden />
                        {meta.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Upload centre</h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Keep application files and payment proofs in separate folders below.
              </p>
            </div>

            <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
              <section className="rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-6">
                <div className="mb-5 flex items-start gap-3 border-b border-[var(--border)] pb-4">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
                    <FileText className="size-5" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      Application documents
                    </h3>
                    <p className="mt-0.5 text-xs leading-5 text-[var(--text-muted)]">
                      Passport, transcripts, offer letters and related files
                    </p>
                  </div>
                </div>
                <LeadAttachmentPanel
                  leadId={lead.id}
                  category="documents"
                  title=""
                  description="PDF, Word, Excel or image · max 15MB"
                />
              </section>

              <section className="rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-6">
                <div className="mb-5 flex items-start gap-3 border-b border-[var(--border)] pb-4">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
                    <CreditCard className="size-5" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      Payment proofs
                    </h3>
                    <p className="mt-0.5 text-xs leading-5 text-[var(--text-muted)]">
                      Receipts, bank transfers and fee payment evidence
                    </p>
                  </div>
                </div>
                <LeadAttachmentPanel
                  leadId={lead.id}
                  category="payments"
                  title=""
                  description="PDF, Word, Excel or image · max 15MB"
                />
              </section>
            </div>
          </section>

          <section className="rounded-3xl border border-[var(--border)] bg-[var(--bg-card)] p-6 shadow-sm sm:p-7">
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                <Eye className="size-5" aria-hidden />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Counsellor review status
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Live updates after your counsellor opens or ticks a document
                </p>
              </div>
            </div>

            {!reviewSummary.length ? (
              <p className="mt-6 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-elevated)]/40 px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                Upload application documents above. Review status will appear here automatically.
              </p>
            ) : (
              <ul className="mt-6 space-y-3">
                {reviewSummary.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)]/60 px-4 py-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--text-primary)]">{item.title}</p>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {item.file_name} · Uploaded {fmt(item.created_at)}
                        </p>
                      </div>
                      {item.staff_verified_at ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="size-3.5" aria-hidden />
                          Verified · {fmt(item.staff_verified_at)}
                        </span>
                      ) : item.staff_viewed_at ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                          <Eye className="size-3.5" aria-hidden />
                          Viewed · {fmt(item.staff_viewed_at)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                          <Clock3 className="size-3.5" aria-hidden />
                          Awaiting review
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
