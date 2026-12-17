import type { Metadata } from "next";
import Link from "next/link";
import { FollowupFeed } from "@/components/leads/followup-feed";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Staff Follow-ups | Global Guidance" };

type LeadRow = {
  id: string;
  student_name: string;
  assigned_to: string | null;
  status: string;
  next_followup_at?: string | null;
};

type ProfileRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

function displayName(p: ProfileRow) {
  return [p.first_name, p.last_name].filter(Boolean).join(" ") || "Unassigned";
}

function fmtWhen(iso: string | null | undefined) {
  if (!iso) return "No reminder set";
  return new Date(iso).toLocaleString("en-LK", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default async function HrFollowupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("hr_manager");
  const params = await searchParams;
  const supabase = await createClient();

  const [leadsRes, profilesRes, followupsRes] = await Promise.all([
    supabase
      .from("leads")
      .select("id, student_name, assigned_to, status")
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .eq("role", "staff")
      .eq("employment_status", "active"),
    supabase
      .from("lead_followups")
      .select("id, lead_id, next_followup_at, created_at, author_id, notes")
      .not("next_followup_at", "is", null)
      .order("next_followup_at", { ascending: true })
      .limit(150),
  ]);

  const names = new Map(
    ((profilesRes.data ?? []) as ProfileRow[]).map((p) => [p.id, displayName(p)]),
  );
  const leads = (leadsRes.data ?? []) as LeadRow[];
  const leadName = new Map(leads.map((l) => [l.id, l.student_name]));
  const leadAssignee = new Map(leads.map((l) => [l.id, l.assigned_to]));

  const reminders = ((followupsRes.data ?? []) as Array<{
    id: string;
    lead_id: string;
    next_followup_at: string;
    author_id: string;
    notes: string | null;
  }>).map((f) => ({
    ...f,
    staffName: names.get(leadAssignee.get(f.lead_id) ?? "") ?? "Unassigned",
    leadName: leadName.get(f.lead_id) ?? "Lead",
  }));

  const byStaff = new Map<string, typeof reminders>();
  for (const item of reminders) {
    const key = item.staffName;
    const list = byStaff.get(key) ?? [];
    list.push(item);
    byStaff.set(key, list);
  }

  const staffGroups = Array.from(byStaff.entries()).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Lead follow-ups"
        title="Staff follow-ups & reminders"
        description="All staff lead reminders in one place - who owns each lead and when the next contact is due."
      />

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--text-primary)]">Reminders by staff</h2>
          <Link
            href="/hr/leads/centre"
            className="text-sm font-semibold text-sky-700 hover:text-sky-800"
          >
            Open Lead Centre
          </Link>
        </div>
        {staffGroups.length === 0 ? (
          <p className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-6 text-sm text-[var(--text-secondary)]">
            No upcoming lead reminders yet.
          </p>
        ) : (
          <div className="space-y-4">
            {staffGroups.map(([staff, items]) => (
              <article
                key={staff}
                className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{staff}</h3>
                  <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                    {items.length} reminder{items.length === 1 ? "" : "s"}
                  </span>
                </div>
                <ul className="space-y-2">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/hr/leads/${item.lead_id}`}
                            className="text-sm font-semibold text-[var(--text-primary)] hover:text-sky-700"
                          >
                            {item.leadName}
                          </Link>
                          {item.notes ? (
                            <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                              {item.notes}
                            </p>
                          ) : null}
                        </div>
                        <p className="text-xs font-semibold text-sky-800">
                          Due {fmtWhen(item.next_followup_at)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </section>

      <FollowupFeed rolePrefix="hr" searchParams={params} />
    </div>
  );
}
