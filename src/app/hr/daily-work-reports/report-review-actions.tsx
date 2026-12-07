"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewDailyReportAction } from "@/app/staff/dashboard/daily-actions";

export function ReportReviewActions({ reportId }: { reportId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  function review(decision: "under_review" | "reviewed" | "revision_requested") {
    setMessage(null);
    startTransition(async () => {
      const result = await reviewDailyReportAction(reportId, decision, comment);
      setMessage(result.message);
      setFailed(!result.ok);
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
        Review comment
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={2000}
          rows={2}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          placeholder="Required when requesting a correction"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => review("under_review")} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700">
          {pending ? "Saving…" : "Start review"}
        </button>
        <button type="button" disabled={pending} onClick={() => review("reviewed")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
          Mark reviewed
        </button>
        <button type="button" disabled={pending || !comment.trim()} onClick={() => review("revision_requested")} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
          Request correction
        </button>
      </div>
      {message ? <p role={failed ? "alert" : "status"} className={`text-sm ${failed ? "text-red-700" : "text-emerald-700"}`}>{message}</p> : null}
    </div>
  );
}
