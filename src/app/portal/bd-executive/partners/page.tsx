import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { CreatePartnerForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "BD Executive Partners | Global Guidance" };

export default async function Page() {
  await requirePosition(["bd_executive"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bd_partners")
    .select("id, name, partner_type, country, status")
    .order("created_at", { ascending: false })
    .limit(80);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="BD Executive" title="Partner / Agent Leads" description="Capture and maintain partner contacts." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreatePartnerForm />
        <div className="space-y-2">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((p) => (
            <article key={String(p.id)} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm">
              <p className="font-semibold">{String(p.name)}</p>
              <p className="text-xs capitalize text-[var(--text-muted)]">
                {String(p.partner_type)} · {String(p.country ?? "—")} · {String(p.status)}
              </p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
