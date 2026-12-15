import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Payment Tracker | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_attachments")
    .select("id, lead_id, title, category, created_at, staff_verified_at")
    .eq("category", "payments")
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Payment Tracker"
        description="Payment files uploaded on leads. Full fee/deposit ledgers expand in Phase 5."
      />
      {error ? (
        <p className="text-sm text-amber-800">{error.message}</p>
      ) : (data ?? []).length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No payment attachments found.</p>
      ) : (
        <ul className="space-y-2">
          {(data ?? []).map((row) => (
            <li key={String(row.id)} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm">
              <Link href={`/staff/leads/${row.lead_id}`} className="font-semibold text-sky-700 hover:underline">
                {String(row.title ?? "Payment file")}
              </Link>
              <span className="ml-2 text-xs text-[var(--text-muted)]">
                {row.staff_verified_at ? "Verified" : "Pending verify"} ·{" "}
                {new Date(String(row.created_at)).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
