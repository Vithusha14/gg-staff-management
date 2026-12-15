import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { PettyCashRequestForm, PettyCashReviewForm } from "@/components/petty-cash/petty-cash-forms";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

type Claim = {
  id: string;
  employee_id: string;
  amount: number;
  currency: string;
  description: string;
  status: string;
  review_note: string | null;
  receipt_path: string | null;
  receipt_file_name: string | null;
  created_at: string;
};

type ProfileName = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

export async function PettyCashCenter({
  role,
}: {
  role: Extract<AppRole, "admin" | "staff" | "hr_manager">;
}) {
  const canReview = role === "admin" || role === "hr_manager";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("petty_cash")
    .select("id, employee_id, amount, currency, description, status, review_note, receipt_path, receipt_file_name, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const claims = (data ?? []) as Claim[];
  let names = new Map<string, string>();
  const receiptUrls = new Map<string, string>();
  let loadError = Boolean(error);

  if (!error) {
    const receipts = claims.filter((claim) => claim.receipt_path);
    const signed = await Promise.all(receipts.map(async (claim) => {
      const { data: signedUrl, error: signedError } = await supabase.storage
        .from("petty-cash-receipts")
        .createSignedUrl(claim.receipt_path!, 300);
      return { claimId: claim.id, signedUrl: signedUrl?.signedUrl, error: signedError };
    }));
    for (const item of signed) {
      if (item.error || !item.signedUrl) {
        console.error("Petty-cash receipt URL could not be created.", item.error?.name ?? "unavailable");
      } else {
        receiptUrls.set(item.claimId, item.signedUrl);
      }
    }
  }

  if (!error && canReview && claims.length) {
    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", [...new Set(claims.map((claim) => claim.employee_id))]);
    if (profilesError) {
      loadError = true;
    } else {
      names = new Map(
        ((profiles ?? []) as ProfileName[]).map((profile) => [
          profile.id,
          [profile.first_name, profile.last_name]
            .filter((name): name is string => Boolean(name?.trim()))
            .join(" ") || "Team member",
        ]),
      );
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Expense claims"
        title={role === "staff" ? "My Petty Cash" : "Petty Cash"}
        description={
          role === "staff"
            ? "Submit and track your claims."
            : "Review pending staff expense claims."
        }
      />
      {role === "staff" ? <PettyCashRequestForm /> : null}
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Claims could not be loaded.</p>
      ) : claims.length === 0 ? (
        <EmptyState title="No claims found" description="Claims visible to your account will appear here." />
      ) : (
        <div className="space-y-3">
          {claims.map((claim) => (
            <article key={claim.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900">{claim.description}</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {canReview ? `${names.get(claim.employee_id) ?? "Team member"} · ` : ""}
                    {new Intl.NumberFormat("en-LK", { style: "currency", currency: claim.currency }).format(Number(claim.amount))}
                    {" · "}{new Date(claim.created_at).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">{claim.status}</span>
              </div>
              {claim.review_note ? <p className="mt-3 text-sm text-slate-600">Review note: {claim.review_note}</p> : null}
              {claim.receipt_path ? (
                receiptUrls.has(claim.id) ? (
                  <a href={receiptUrls.get(claim.id)} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-semibold text-sky-800 underline-offset-4 hover:underline">
                    View private receipt{claim.receipt_file_name ? ` · ${claim.receipt_file_name}` : ""}
                  </a>
                ) : (
                  <p className="mt-3 text-sm text-amber-800">Receipt unavailable. It may not have finished uploading.</p>
                )
              ) : null}
              {canReview && claim.status === "pending" ? <PettyCashReviewForm id={claim.id} /> : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
