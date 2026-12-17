import type { Metadata } from "next";
import Link from "next/link";
import { Phone } from "lucide-react";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { LeadWorkflowUnavailable } from "@/components/leads/lead-workflow-unavailable";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { getFollowupFeed, isLeadWorkflowReady } from "@/lib/leads/server";

export const instant = false;

export const metadata: Metadata = { title: "My Leads · Follow-ups | Global Guidance" };

export default async function StaffLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireRole("staff");
  if (!(await isLeadWorkflowReady())) return <LeadWorkflowUnavailable />;

  const params = await searchParams;
  const rawPage = Array.isArray(params.page) ? params.page[0] : params.page;
  const parsedPage = Number.parseInt(rawPage ?? "", 10);
  const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;

  const [feed, leadsRes] = await Promise.all([
    getFollowupFeed(page, 25),
    (async () => {
      const supabase = await createClient();
      return supabase
        .from("leads")
        .select("id, student_name, student_phone, student_email, status, updated_at")
        .eq("assigned_to", profile.id)
        .order("updated_at", { ascending: false })
        .limit(40);
    })(),
  ]);

  const pageCount = feed.ok ? Math.max(1, Math.ceil(feed.count / 25)) : 1;
  const assigned = (leadsRes.data ?? []) as Array<{
    id: string;
    student_name: string;
    student_phone: string | null;
    student_email: string | null;
    status: string;
  }>;
  const phoneByLead = new Map(assigned.map((l) => [l.id, l.student_phone]));

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="My Leads"
        title="Follow-ups"
        description="This page shows follow-up activity only. Open Lead Centre for profile, phone calls, notes, and full lead tools."
        action={
          <Link
            href="/staff/leads/centre"
            className="gg-btn inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold"
          >
            Open Lead Centre
          </Link>
        }
      />

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Quick call from assigned leads</h2>
          <Link href="/staff/leads/centre" className="text-xs font-semibold text-[var(--accent)] hover:underline">
            Full centre →
          </Link>
        </div>
        {!assigned.length ? (
          <p className="text-sm text-[var(--text-muted)]">No assigned leads yet.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {assigned.map((lead) => (
              <li
                key={lead.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{lead.student_name}</p>
                  <p className="truncate text-[11px] capitalize text-[var(--text-muted)]">{lead.status}</p>
                </div>
                {lead.student_phone ? (
                  <Link
                    href={`/staff/leads/centre?lead=${lead.id}&tab=phone_calls`}
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white"
                    title={`Call ${lead.student_phone}`}
                    aria-label={`Open phone records for ${lead.student_name}`}
                  >
                    <Phone className="size-4" aria-hidden />
                  </Link>
                ) : (
                  <Link
                    href={`/staff/leads/centre?lead=${lead.id}`}
                    className="text-[11px] font-semibold text-[var(--accent)]"
                  >
                    Open
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Follow-up history</h2>
          <p className="text-xs text-[var(--text-muted)]">Logged interactions across your assigned leads.</p>
        </div>
        {!feed.ok ? (
          <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
            Follow-up history could not be loaded.
          </p>
        ) : feed.items.length === 0 ? (
          <EmptyState
            title="No follow-up records"
            description="Log calls and notes from Lead Centre - they will appear here."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {feed.items.map((item) => (
              <article
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-sm"
              >
                <div className="min-w-0">
                  <Link
                    href={`/staff/leads/centre?lead=${item.lead.id}`}
                    className="font-semibold text-[var(--accent)] hover:underline"
                  >
                    {item.lead.student_name}
                  </Link>
                  <p className="mt-0.5 text-xs capitalize text-[var(--text-muted)]">
                    {item.interaction_type} ·{" "}
                    {new Date(item.created_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                  </p>
                  <p className="mt-2 text-sm text-[var(--text-primary)]">{item.notes}</p>
                  {item.next_followup_at ? (
                    <p className="mt-2 text-[11px] font-semibold text-amber-700">
                      Next:{" "}
                      {new Date(item.next_followup_at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}
                    </p>
                  ) : null}
                </div>
                {phoneByLead.get(item.lead.id) ? (
                  <Link
                    href={`/staff/leads/centre?lead=${item.lead.id}&tab=phone_calls`}
                    className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  >
                    <Phone className="size-3.5" />
                    Call
                  </Link>
                ) : (
                  <Link
                    href={`/staff/leads/centre?lead=${item.lead.id}`}
                    className="mt-auto text-xs font-semibold text-[var(--accent)]"
                  >
                    Open
                  </Link>
                )}
              </article>
            ))}
          </div>
        )}
        {feed.ok && pageCount > 1 ? (
          <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-xs shadow-sm">
            <Link
              href={`/staff/leads?page=${Math.max(1, page - 1)}`}
              className={page <= 1 ? "pointer-events-none opacity-40" : "font-semibold text-[var(--accent)]"}
            >
              Previous
            </Link>
            <span className="text-[var(--text-muted)]">
              Page {page} / {pageCount}
            </span>
            <Link
              href={`/staff/leads?page=${Math.min(pageCount, page + 1)}`}
              className={page >= pageCount ? "pointer-events-none opacity-40" : "font-semibold text-[var(--accent)]"}
            >
              Next
            </Link>
          </div>
        ) : null}
      </section>
    </div>
  );
}
