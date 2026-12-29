import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { PartnerCommForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { OpenEmailLink } from "@/components/comms/open-email-link";
import { emailPath } from "@/lib/positions/paths";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Partner Communications | Global Guidance" };

export default async function BdPartnerCommsPage() {
  const profile = await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const [partnersRes, commsRes] = await Promise.all([
    supabase.from("bd_partners").select("id, name").eq("status", "active").order("name"),
    supabase
      .from("bd_partner_communications")
      .select("id, partner_id, topic, outcome, action_item, created_at")
      .order("created_at", { ascending: false })
      .limit(80),
  ]);

  const partnerNames = new Map(
    (partnersRes.data ?? []).map((p) => [String(p.id), String(p.name)]),
  );

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="Partner Communications"
        description="Topic, outcome and action items for partner conversations."
        action={<OpenEmailLink href={emailPath(profile)} />}
      />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <PartnerCommForm
          partners={(partnersRes.data ?? []).map((p) => ({
            id: String(p.id),
            name: String(p.name),
          }))}
        />
        <div className="space-y-3">
          {commsRes.error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(commsRes.error.message)}</p>
          ) : (commsRes.data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No communications logged.</p>
          ) : (
            (commsRes.data ?? []).map((c) => (
              <article key={String(c.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <p className="text-xs text-[var(--text-muted)]">
                  {partnerNames.get(String(c.partner_id)) ?? "Partner"} ·{" "}
                  {new Date(String(c.created_at)).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                </p>
                <p className="mt-1 font-semibold">{String(c.topic)}</p>
                {c.outcome ? <p className="mt-1 text-sm">Outcome: {String(c.outcome)}</p> : null}
                {c.action_item ? (
                  <p className="mt-1 text-sm text-sky-800 dark:text-sky-300">
                    Action: {String(c.action_item)}
                  </p>
                ) : null}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
