import type { Metadata } from "next";
import Link from "next/link";
import { PaymentsWorkspace } from "@/components/portal/admissions-workspaces";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Payment Tracker | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  const supabase = await createClient();
  const { data } = await supabase
    .from("lead_attachments")
    .select("id, lead_id, title, staff_verified_at, created_at")
    .eq("category", "payments")
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Payment Tracker"
        description="Application fees, deposits, visa fees and service charges per student. Receipts uploaded on leads are listed below."
      />
      <PaymentsWorkspace />
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
        <h3 className="text-sm font-bold">Recent payment files on leads</h3>
        {(data ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">No payment attachments found.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {(data ?? []).map((row) => (
              <li key={String(row.id)} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/staff/leads/${row.lead_id}`} className="font-semibold text-sky-700 hover:underline dark:text-sky-300">
                  {String(row.title ?? "Payment file")}
                </Link>
                <span className="text-xs text-[var(--text-muted)]">
                  {row.staff_verified_at ? "Verified" : "Pending verification"} ·{" "}
                  {new Date(String(row.created_at)).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
