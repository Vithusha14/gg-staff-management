import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { CreatePartnerForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Partners & Agents | Global Guidance" };

export default async function BdPartnersPage() {
  await requirePosition(["head_bd_visa"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bd_partners")
    .select("id, name, partner_type, country, city, contact_name, contact_phone, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD & Visa"
        title="Partner / Agent Management"
        description="Maintain the partner and agent network."
      />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <CreatePartnerForm />
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          {error ? (
            <p className="p-4 text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-3 py-3">Name</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Location</th>
                  <th className="px-3 py-3">Contact</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((p) => (
                  <tr key={String(p.id)} className="border-b border-[var(--border)]">
                    <td className="px-3 py-3 font-medium">{String(p.name)}</td>
                    <td className="px-3 py-3 capitalize">{String(p.partner_type)}</td>
                    <td className="px-3 py-3">
                      {[p.city, p.country].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="px-3 py-3">
                      {String(p.contact_name ?? "—")}
                      {p.contact_phone ? ` · ${p.contact_phone}` : ""}
                    </td>
                    <td className="px-3 py-3 capitalize">{String(p.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
