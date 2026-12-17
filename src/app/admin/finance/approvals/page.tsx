import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CreateApprovalForm, ReviewApprovalForm } from "@/components/admin/phase5-forms";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "CEO Approvals | Global Guidance" };

export default async function AdminCeoApprovalsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ceo_approval_requests")
    .select(
      "id, request_type, title, amount, currency, status, notes, created_at, reviewed_at",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Founder & CEO"
        title="Final approvals"
        description="Discount, refund and expense approvals beyond leave and petty cash."
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Apply Phase 5 migration ({error.message}).
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreateApprovalForm />
        <div className="space-y-3">
          {(data ?? []).length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500 shadow-sm">
              No approval requests yet.
            </p>
          ) : (
            (data ?? []).map((row) => (
              <article
                key={String(row.id)}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {String(row.request_type)} · {String(row.status)}
                    </p>
                    <h3 className="mt-1 font-bold text-slate-900">{String(row.title)}</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {row.amount == null
                        ? "No amount"
                        : `${row.currency} ${Number(row.amount).toLocaleString("en-LK")}`}
                    </p>
                    {row.notes ? (
                      <p className="mt-2 text-sm text-slate-500">{String(row.notes)}</p>
                    ) : null}
                  </div>
                  {row.status === "pending" ? (
                    <ReviewApprovalForm id={String(row.id)} />
                  ) : (
                    <p className="text-xs text-slate-500">
                      Reviewed {row.reviewed_at ? String(row.reviewed_at).slice(0, 10) : "—"}
                    </p>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
