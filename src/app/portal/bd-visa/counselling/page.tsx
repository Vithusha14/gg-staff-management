import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Counselling Sessions | Global Guidance" };

export default async function BdCounsellingPage() {
  const profile = await requirePosition(["head_bd_visa"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("counselling_records")
    .select("id, session_at, summary, outcome, lead_id, counsellor_id, created_at")
    .order("session_at", { ascending: false })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="Counselling Sessions"
        description="Recent counselling records from the existing CRM table. Lead follow-ups remain in Lead Centre."
        action={
          <Link
            href={paths.leads}
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
          >
            Lead Centre
          </Link>
        }
      />
      {error ? (
        <p className="text-sm text-amber-800">
          Counselling records could not be loaded ({dbErrorMessage(error.message)}). Admin counselling module may
          still hold the source entries.
        </p>
      ) : (data ?? []).length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No counselling records found.</p>
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((row) => (
            <article
              key={String(row.id)}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4"
            >
              <p className="text-xs text-[var(--text-muted)]">
                {new Date(String(row.session_at ?? row.created_at)).toLocaleString("en-LK", {
                  timeZone: "Asia/Colombo",
                })}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm">
                {String(row.summary ?? "No summary")}
              </p>
              {row.outcome ? (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Outcome: {String(row.outcome)}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
