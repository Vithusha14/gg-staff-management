"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Eye, FileWarning, X } from "lucide-react";
import { reviewLeadRemovalAction } from "@/app/staff-actions";
import type { PendingLeadRemovalRequest } from "@/lib/leads/server";

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-LK", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LeadRemovalRequestsPanel({
  requests,
  detailBasePath,
  loadError = null,
  alwaysShow = false,
}: {
  requests: PendingLeadRemovalRequest[];
  detailBasePath: string;
  loadError?: string | null;
  alwaysShow?: boolean;
}) {
  if (requests.length === 0 && !alwaysShow && !loadError) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-600">
            Staff requests
          </p>
          <h2 className="mt-1 text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Pending lead removal ({requests.length})
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Staff asked to remove these leads from their list. Approve to unassign,
            reject to keep the assignment, or view the lead first.
          </p>
        </div>
        {requests.length > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <FileWarning className="size-3.5" aria-hidden />
            Needs review
          </span>
        ) : null}
      </div>

      {loadError ? (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
        >
          {loadError}
        </p>
      ) : null}

      {requests.length === 0 && !loadError ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-10 text-center">
          <FileWarning
            className="mx-auto size-8 text-[var(--text-muted)]"
            aria-hidden
          />
          <p className="mt-3 text-sm font-medium text-[var(--text-secondary)]">
            No pending removal requests
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            When staff deletes a lead from Lead Centre, the request shows up here
            for HR or Admin.
          </p>
        </div>
      ) : requests.length === 0 ? null : (
        <ul className="space-y-3">
          {requests.map((item) => (
            <LeadRemovalRequestRow
              key={item.id}
              item={item}
              detailBasePath={detailBasePath}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function LeadRemovalRequestRow({
  item,
  detailBasePath,
}: {
  item: PendingLeadRemovalRequest;
  detailBasePath: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const viewHref = `${detailBasePath}/centre?lead=${encodeURIComponent(item.lead_id)}&tab=profile`;

  function review(decision: "approved" | "rejected") {
    setNotice(null);
    start(async () => {
      const res = await reviewLeadRemovalAction(item.id, decision);
      if (res.status === "success") {
        router.refresh();
      } else {
        setNotice(res.message ?? "Could not update this request.");
      }
    });
  }

  return (
    <li className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-bold text-[var(--text-primary)]">
              {item.student_name}
            </p>
            <span className="rounded-md bg-[var(--bg-card)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
              from {item.requester_name}
            </span>
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {item.student_email || item.student_phone || "No contact on file"}
          </p>
          {item.reason ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Reason:{" "}
              <span className="text-[var(--text-primary)]">{item.reason}</span>
            </p>
          ) : null}
          <p className="text-[11px] text-[var(--text-muted)]">
            Requested {formatWhen(item.created_at)}
          </p>
          {notice ? (
            <p role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-300">
              {notice}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <Link
            href={viewHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:border-sky-500/40 hover:text-sky-600"
          >
            <Eye className="size-3.5" aria-hidden />
            View lead
          </Link>
          <button
            type="button"
            disabled={pending}
            onClick={() => review("rejected")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-card)] disabled:opacity-50"
          >
            <X className="size-3.5" aria-hidden />
            Reject
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => review("approved")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <Check className="size-3.5" aria-hidden />
            {pending ? "Saving…" : "Approve & unassign"}
          </button>
        </div>
      </div>
    </li>
  );
}
