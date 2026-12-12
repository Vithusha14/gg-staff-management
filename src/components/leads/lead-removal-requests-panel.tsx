"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reviewLeadRemovalAction } from "@/app/staff-actions";
import type { PendingLeadRemovalRequest } from "@/lib/leads/server";

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-LK", { timeZone: "Asia/Colombo" });
}

export function LeadRemovalRequestsPanel({
  requests,
  detailBasePath,
  alwaysShow = false,
}: {
  requests: PendingLeadRemovalRequest[];
  detailBasePath: string;
  alwaysShow?: boolean;
}) {
  if (requests.length === 0 && !alwaysShow) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm sm:p-5">
      <div className="mb-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-700">
          Staff requests
        </p>
        <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
          Pending lead removal ({requests.length})
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Staff asked to remove these leads from their list. Approve to unassign; reject to keep the assignment.
        </p>
      </div>
      {requests.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-6 text-sm text-[var(--text-secondary)]">
          No pending removal requests. When staff taps delete on a lead, the request appears here for Admin approval.
        </p>
      ) : (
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
    <li className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-[var(--text-primary)]">
          {item.student_name}
          <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
            {item.requester_name}
          </span>
        </p>
        <p className="text-xs text-[var(--text-secondary)]">
          {item.student_email || item.student_phone || "No contact on file"}
          {item.reason ? (
            <>
              {" "}
              · Reason: <span className="text-[var(--text-primary)]">{item.reason}</span>
            </>
          ) : null}
        </p>
        <p className="text-[11px] text-[var(--text-muted)]">
          Requested {formatWhen(item.created_at)}
          {" · "}
          <a
            href={`${detailBasePath}/${item.lead_id}`}
            className="font-semibold text-sky-700 hover:text-sky-900"
          >
            Open lead
          </a>
        </p>
        {notice ? (
          <p role="alert" className="text-xs font-medium text-amber-900">
            {notice}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => review("rejected")}
          className="inline-flex h-9 items-center rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-card)] disabled:opacity-50"
        >
          Reject
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => review("approved")}
          className="inline-flex h-9 items-center rounded-lg bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
        >
          Approve & unassign
        </button>
      </div>
    </li>
  );
}