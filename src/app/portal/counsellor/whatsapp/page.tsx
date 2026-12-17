import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "WhatsApp Quick Contact | Global Guidance" };

function waLink(phone: string | null, name: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const text = encodeURIComponent(`Hi ${name}, this is Global Guidance.`);
  return `https://wa.me/${digits}?text=${text}`;
}

export default async function Page() {
  const profile = await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select("id, student_name, student_phone")
    .eq("assigned_to", profile.id)
    .order("updated_at", { ascending: false })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Counsellor"
        title="WhatsApp Quick Contact"
        description="One-tap WhatsApp links for your assigned students (opens WhatsApp with a starter message)."
      />
      {error ? (
        <p className="text-sm text-rose-700">{dbErrorMessage(error.message)}</p>
      ) : (data ?? []).length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No assigned leads with contact info.</p>
      ) : (
        <ul className="space-y-2">
          {(data ?? []).map((lead) => {
            const href = waLink(
              lead.student_phone == null ? null : String(lead.student_phone),
              String(lead.student_name ?? "there"),
            );
            return (
              <li
                key={String(lead.id)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-semibold">{String(lead.student_name)}</p>
                  <p className="text-xs text-[var(--text-muted)]">{String(lead.student_phone ?? "No phone")}</p>
                </div>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    WhatsApp
                  </a>
                ) : (
                  <span className="text-xs text-[var(--text-muted)]">No phone</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
