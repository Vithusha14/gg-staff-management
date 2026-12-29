import type { Metadata } from "next";
import { PartnerCommForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { OpenEmailLink } from "@/components/comms/open-email-link";
import { emailPath } from "@/lib/positions/paths";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "BD Partner Comms | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["bd_executive"]);
  const supabase = await createClient();
  const [partnersRes, commsRes] = await Promise.all([
    supabase.from("bd_partners").select("id, name").eq("status", "active").order("name"),
    supabase
      .from("bd_partner_communications")
      .select("id, partner_id, topic, outcome, action_item, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const names = new Map((partnersRes.data ?? []).map((p) => [String(p.id), String(p.name)]));

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="BD Executive" title="Partner Communications Log" description="Topic, outcome and action items." action={<OpenEmailLink href={emailPath(profile)} />} />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <PartnerCommForm
          partners={(partnersRes.data ?? []).map((p) => ({ id: String(p.id), name: String(p.name) }))}
        />
        <div className="space-y-3">
          {(commsRes.data ?? []).map((c) => (
            <article key={String(c.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <p className="text-xs text-[var(--text-muted)]">{names.get(String(c.partner_id)) ?? "Partner"}</p>
              <p className="mt-1 font-semibold">{String(c.topic)}</p>
              {c.outcome ? <p className="mt-1">Outcome: {String(c.outcome)}</p> : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
