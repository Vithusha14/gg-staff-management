import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { ApprovalRequestForm } from "@/components/portal/approval-request-form";
import { StatusPill } from "@/components/portal/status-pill";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "CEO Approval Requests | Global Guidance" };

export default async function Page() {
  await requirePosition(["coo"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ceo_approval_requests")
    .select("id, request_type, title, amount, currency, status, notes, created_at, reviewed_at")
    .order("created_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="COO"
        title="CEO Approval Requests"
        description="Discounts, refunds and expenses above your authority go to the Founder & CEO. You only see requests you submitted."
      />
      <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
        <ApprovalRequestForm />
        <ul className="space-y-3">
          {error ? <li className="text-sm text-amber-800">{dbErrorMessage(error.message)}</li> : null}
          {(data ?? []).length === 0 && !error ? (
            <li className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
              No requests yet.
            </li>
          ) : null}
          {(data ?? []).map((r) => (
            <li key={String(r.id)} className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{String(r.title)}</p>
                  <p className="text-xs capitalize text-[var(--text-muted)]">
                    {String(r.request_type)}
                    {r.amount != null ? ` · ${String(r.currency)} ${Number(r.amount).toLocaleString("en-LK")}` : ""}
                  </p>
                </div>
                <StatusPill value={String(r.status)} />
              </div>
              {r.notes ? <p className="text-sm text-[var(--text-secondary)]">{String(r.notes)}</p> : null}
              <p className="text-xs text-[var(--text-muted)]">
                Sent {new Date(String(r.created_at)).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}
                {r.reviewed_at
                  ? ` · Reviewed ${new Date(String(r.reviewed_at)).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}`
                  : ""}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
